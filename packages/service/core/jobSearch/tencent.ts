import { z } from 'zod';
import * as cheerio from 'cheerio';
import type { JobListing, JobSearchInput } from '@fastgpt/global/core/jobSearch/type';
import {
  buildJobKeywords,
  matchesJobDirection,
  matchesJobLocation
} from '@fastgpt/global/core/jobSearch/utils';
import { readJobSource } from './http';
import type { JobSourceResult } from './type';

const PostSchema = z.object({
  PostId: z.string().regex(/^\d+$/),
  RecruitPostName: z.string(),
  LocationName: z.string(),
  Responsibility: z.string(),
  LastUpdateTime: z.string(),
  RequireWorkYearsName: z.string().optional(),
  IsValid: z.boolean().optional(),
  Requirement: z.string().optional()
});
const QuerySchema = z.object({
  Code: z.literal(200),
  Data: z.object({ Count: z.number().int().nonnegative(), Posts: z.array(PostSchema).max(100) })
});
const DetailSchema = z.object({ Code: z.literal(200), Data: PostSchema });

/** 腾讯官方公开字段归一化；不猜测未公布的薪资、学历或截止日期。 */
export function parseTencentJob(value: unknown): JobListing | undefined {
  const post = PostSchema.parse(value);
  if (post.IsValid === false || post.RecruitPostName.includes('实习')) return;
  const clean = (text: string) => cheerio.load(text).text().replace(/\r\n/g, '\n').trim();
  const requirement = clean(post.Requirement ?? '');
  const description = [clean(post.Responsibility), requirement ? `岗位要求：\n${requirement}` : '']
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 6000);
  if (!description || !post.RecruitPostName.trim()) return;
  const date = post.LastUpdateTime.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
  const refreshedAt = date
    ? `${date[1]}-${date[2].padStart(2, '0')}-${date[3].padStart(2, '0')}`
    : (post.LastUpdateTime.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? '');
  const education =
    requirement.match(/(?:博士|硕士|研究生|本科|大专|专科)(?:及以上|以上)?(?:学历)?/)?.[0] ?? '';
  return {
    id: `tc_${post.PostId}`,
    source: 'tencent',
    employmentType: 'fulltime',
    title: clean(post.RecruitPostName),
    company: '腾讯',
    city: clean(post.LocationName),
    salary: '',
    education,
    experience: post.RequireWorkYearsName ?? '',
    schedule: '',
    description,
    address: clean(post.LocationName),
    refreshedAt,
    deadline: '',
    url: `https://careers.tencent.com/zh-cn/jobdesc.html?postId=${post.PostId}`,
    reason: ''
  };
}

/** 扩展岗位名称写法，并先扫描公开搜索候选再筛城市；详情批次不会被其他城市挤占。 */
export async function searchTencentJobs(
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
  const posts = new Map<string, z.infer<typeof PostSchema>>();
  const nativeTotals = new Map<string, number>();
  const limit = input.pageSize ?? 20;
  const start = ((input.page ?? 1) - 1) * limit;
  try {
    for (let nativePage = 1; nativePage <= 2; nativePage++) {
      const queries = keywords.filter(
        (keyword) => nativePage === 1 || (nativeTotals.get(keyword) ?? 0) > 100
      );
      for (let offset = 0; offset < queries.length; offset += 2) {
        budget.throwIfAborted();
        const batch = await Promise.allSettled(
          queries.slice(offset, offset + 2).map(async (keyword) => {
            const url = new URL('https://careers.tencent.com/tencentcareer/api/post/Query');
            url.search = new URLSearchParams({
              keyword,
              pageIndex: String(nativePage),
              pageSize: '100',
              language: 'zh-cn',
              area: 'cn'
            }).toString();
            const value: unknown = JSON.parse(
              await readJobSource(url, AbortSignal.any([budget, AbortSignal.timeout(12000)]))
            );
            return { keyword, response: QuerySchema.parse(value) };
          })
        );
        for (const entry of batch) {
          if (entry.status === 'rejected') {
            signal.throwIfAborted();
            result.warnings.push('腾讯有一个检索词或公开页未能读取。');
            continue;
          }
          result.available = true;
          nativeTotals.set(entry.value.keyword, entry.value.response.Data.Count);
          for (const post of entry.value.response.Data.Posts) {
            if (
              post.IsValid === true &&
              matchesJobLocation(post.LocationName, input.city) &&
              posts.size < 300
            )
              posts.set(post.PostId, post);
          }
        }
      }
    }
    if ([...nativeTotals.values()].some((count) => count > 200))
      result.warnings.push(
        '腾讯每个检索词只扫描前200条公开候选，不代表官网全部岗位；可调整关键词继续查找。'
      );
    result.discoveredCount = posts.size;
    result.hasMore = posts.size > start + limit;
    const selected = [...posts.values()].slice(start, start + limit);
    for (let offset = 0; offset < selected.length; offset += 3) {
      budget.throwIfAborted();
      const batch = await Promise.allSettled(
        selected.slice(offset, offset + 3).map(async (candidate) => {
          const url = new URL('https://careers.tencent.com/tencentcareer/api/post/ByPostId');
          url.search = new URLSearchParams({
            postId: candidate.PostId,
            language: 'zh-cn'
          }).toString();
          const raw: unknown = JSON.parse(
            await readJobSource(url, AbortSignal.any([budget, AbortSignal.timeout(8000)]))
          );
          const detail = DetailSchema.parse(raw);
          if (detail.Data.PostId !== candidate.PostId) throw new Error('JOB_SOURCE_ID_MISMATCH');
          const job = parseTencentJob({ ...detail.Data, IsValid: candidate.IsValid });
          if (
            job &&
            matchesJobLocation(job.city, input.city) &&
            matchesJobDirection(job, input.keyword)
          )
            return job;
        })
      );
      for (const entry of batch) {
        result.scannedCount++;
        if (entry.status === 'fulfilled') {
          if (entry.value) result.jobs.push(entry.value);
        } else {
          signal.throwIfAborted();
          result.warnings.push('腾讯有一条岗位详情未能核实，本次已跳过。');
        }
      }
    }
  } catch {
    signal.throwIfAborted();
    result.warnings.push('腾讯本次达到检索时间预算或读取失败，已保留核实到的岗位；可重试本批。');
  }
  result.discoveredCount = posts.size;
  result.hasMore = posts.size > start + limit;
  return result;
}
