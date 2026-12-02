import { z } from 'zod';
import * as cheerio from 'cheerio';
import type { JobListing, JobSearchInput } from '@fastgpt/global/core/jobSearch/type';
import {
  buildJobKeywords,
  matchesJobDirection,
  matchesJobRoleTitle
} from '@fastgpt/global/core/jobSearch/utils';
import { readJobSource } from './http';
import type { JobSourceResult } from './type';

const CitySchema = z.object({ name: z.string(), value: z.string().regex(/^\d{6}$/) });
type City = z.infer<typeof CitySchema>;
const CitiesSchema = z.array(CitySchema).max(6000);
const PostSchema = z.object({
  jobId: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),
  jobName: z.string(),
  recName: z.string(),
  degreeName: z.string().optional(),
  updateDate: z.number().optional(),
  lowMonthPay: z.number().optional(),
  highMonthPay: z.number().optional()
});
const ListSchema = z.object({
  flag: z.literal(true),
  data: z.object({ list: z.array(PostSchema).max(100) })
});
const DescriptionSchema = z.object({
  gwzz: z.string().optional(),
  rzzg: z.string().optional(),
  xzfl: z.string().optional()
});
let cityCache: { data: City[]; expires: number } | undefined;

/** 只从平台明确的岗位区域提取事实；城市按官方目录和岗位地点二次核实，不能用公司所在地替代。 */
export function parseNcssJob({
  html,
  post: rawPost,
  city,
  locations = []
}: {
  html: string;
  post: unknown;
  city?: City;
  locations?: City[];
}): JobListing | undefined {
  const post = PostSchema.parse(rawPost);
  const $ = cheerio.load(html);
  const root = $('.job');
  const title = root.find('#jobName').text().trim();
  // 同页有多个空 jobId 表单占位；只以实际带值的岗位标识核实，拒绝互相冲突的标识。
  const detailIds = [
    ...new Set(
      $('input[name="jobId"]')
        .map((_, el) => String($(el).val() ?? '').trim())
        .get()
        .filter(Boolean)
    )
  ];
  if (
    !title ||
    title !== post.jobName.trim() ||
    detailIds.length !== 1 ||
    detailIds[0] !== post.jobId
  )
    return;
  const rootText = root.text();
  if (/职位已下线|职位已关闭|职位已结束|招聘已结束/.test(rootText)) return;
  const address = root
    .find('.address .site-tag')
    .map((_, el) => $(el).text().trim())
    .get()
    .join(' / ');
  if (
    city &&
    ![
      city,
      ...locations.filter(
        (item) => city.value.endsWith('00') && item.value.startsWith(city.value.slice(0, 4))
      )
    ].some((item) => address.includes(item.name))
  )
    return;
  let description = $('.jobdetail-box .mainContent').first().text().trim();
  if (description.startsWith('{')) {
    try {
      const parts = DescriptionSchema.parse(JSON.parse(description));
      description = [parts.gwzz, parts.rzzg, parts.xzfl].filter(Boolean).join('\n\n');
    } catch {
      return;
    }
  }
  if (!description) return;
  const typeText = root.find('.work').first().text();
  const employmentType = typeText.includes('实习')
    ? 'internship'
    : typeText.includes('全职')
      ? 'fulltime'
      : 'unknown';
  const date = post.updateDate ? new Date(post.updateDate + 8 * 3600000) : undefined;
  // 官方列表 low/highMonthPay 使用 K/月；0/0 为面议，不把数字猜成元或年薪。
  const salary =
    post.lowMonthPay && post.highMonthPay ? `${post.lowMonthPay}-${post.highMonthPay}K/月` : '';
  return {
    id: `ncss_${post.jobId}`,
    source: 'ncss',
    employmentType,
    detailLevel: 'full',
    title,
    company: $('#realCorpName').text().trim() || post.recName,
    city: city ? city.name.replace(/市$/, '') : address,
    address,
    salary,
    education: post.degreeName ?? '',
    experience: '',
    schedule: '',
    description: description.slice(0, 6000),
    refreshedAt: date && Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : '',
    deadline: '',
    url: `https://www.ncss.cn/student/jobs/${post.jobId}/detail.html`,
    reason: ''
  };
}

/** 多企业公共就业来源；先取得各检索词真实候选，交错读取详情，不信任平台固定的分页总数200。 */
export async function searchNcssJobs(
  input: JobSearchInput,
  signal: AbortSignal
): Promise<JobSourceResult> {
  const result: JobSourceResult = {
    jobs: [],
    warnings: [],
    available: false,
    hasMore: false,
    scannedCount: 0,
    discoveredCount: 0
  };
  const budget = AbortSignal.any([signal, AbortSignal.timeout(55000)]);
  const keywords = input.searchKeywords ?? buildJobKeywords(input.keyword);
  const byKeyword = new Map<string, z.infer<typeof PostSchema>[]>();
  const candidates: z.infer<typeof PostSchema>[] = [];
  const limit = input.pageSize ?? 20;
  const start = ((input.page ?? 1) - 1) * limit;
  try {
    let city: City | undefined;
    let locations: City[] = [];
    if (input.city !== '全国') {
      if (!cityCache || cityCache.expires < Date.now()) {
        const data = CitiesSchema.parse(
          JSON.parse(
            await readJobSource(
              'https://www.ncss.cn/student/code?type=areacodejc',
              AbortSignal.any([budget, AbortSignal.timeout(12000)])
            )
          )
        );
        cityCache = { data, expires: Date.now() + 86400000 };
      }
      locations = cityCache.data;
      const cities = locations.filter(
        (item) => item.name.replace(/市$/, '') === input.city.replace(/市$/, '')
      );
      if (cities.length !== 1) throw new Error('NCSS_CITY_UNKNOWN');
      city = cities[0];
    }
    for (let offset = 0; offset < keywords.length; offset += 2) {
      budget.throwIfAborted();
      const batch = await Promise.allSettled(
        keywords.slice(offset, offset + 2).map(async (keyword) => {
          const found: z.infer<typeof PostSchema>[] = [];
          for (let page = 1; page <= 2; page++) {
            const url = new URL('https://www.ncss.cn/student/jobs/jobslist/ajax/');
            url.search = new URLSearchParams({
              areaCode: city?.value ?? '',
              jobName: keyword,
              offset: String(page),
              limit: '20'
            }).toString();
            try {
              const data = ListSchema.parse(
                JSON.parse(
                  await readJobSource(url, AbortSignal.any([budget, AbortSignal.timeout(10000)]))
                )
              );
              result.available = true;
              found.push(...data.data.list);
              if (data.data.list.length < 20) break;
            } catch (error) {
              signal.throwIfAborted();
              if (!found.length) throw error;
              result.warnings.push('公共就业平台后续公开页读取失败，保留前页候选。');
              break;
            }
          }
          return { keyword, found };
        })
      );
      for (const entry of batch) {
        if (entry.status === 'fulfilled') byKeyword.set(entry.value.keyword, entry.value.found);
        else {
          signal.throwIfAborted();
          result.warnings.push('公共就业平台有一个检索词未能读取。');
        }
      }
    }
    const seenIds = new Set<string>();
    const groups = [...byKeyword.values()];
    for (let index = 0; index < Math.max(0, ...groups.map((group) => group.length)); index++) {
      for (const group of groups) {
        const post = group[index];
        if (post && !seenIds.has(post.jobId) && matchesJobRoleTitle(post.jobName, input.keyword)) {
          seenIds.add(post.jobId);
          candidates.push(post);
        }
      }
    }
    result.discoveredCount = candidates.length;
    result.hasMore = candidates.length > start + limit;
    const selected = candidates.slice(start, start + limit);
    const seenFacts = new Set<string>();
    for (let offset = 0; offset < selected.length; offset += 3) {
      budget.throwIfAborted();
      const batch = await Promise.allSettled(
        selected.slice(offset, offset + 3).map(async (post) => {
          const html = await readJobSource(
            `https://www.ncss.cn/student/jobs/${post.jobId}/detail.html`,
            AbortSignal.any([budget, AbortSignal.timeout(8000)])
          );
          return parseNcssJob({ html, post, city, locations });
        })
      );
      for (const entry of batch) {
        result.scannedCount++;
        if (entry.status === 'rejected') {
          signal.throwIfAborted();
          result.warnings.push('公共就业平台有一条详情未能核实。');
          continue;
        }
        const job = entry.value;
        if (!job || !matchesJobDirection(job, input.keyword)) continue;
        const kind = input.employmentType ?? 'internship';
        if (kind !== 'all' && job.employmentType !== kind) continue;
        const facts = [
          job.title,
          job.company,
          job.city,
          job.salary,
          job.employmentType,
          job.description.replace(/\s+/g, '')
        ].join('\n');
        if (seenFacts.has(facts)) continue;
        seenFacts.add(facts);
        result.jobs.push(job);
      }
    }
  } catch {
    signal.throwIfAborted();
    result.warnings.push('公共就业平台达到读取预算、城市未能确认或访问失败，保留已核实岗位。');
  }
  result.discoveredCount = candidates.length;
  result.hasMore = candidates.length > start + limit;
  return result;
}
