import * as cheerio from 'cheerio';
import type { JobListing, JobSearchInput } from '@fastgpt/global/core/jobSearch/type';
import {
  buildJobKeywords,
  matchesJobDirection,
  matchesJobLocation
} from '@fastgpt/global/core/jobSearch/utils';
import { readJobSource } from './http';
import type { JobSourceResult } from './type';

const origin = 'https://www.shixiseng.com';

/** 仅接受实习僧公开详情链接；不接受调用方提供的任意 URL，也不跟随跨域跳转。 */
export function normalizeJobUrl(value: string): string | undefined {
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin || !/^\/intern\/inn_[a-z0-9]+$/.test(url.pathname)) return;
    return `${origin}${url.pathname}`;
  } catch {
    return;
  }
}

/** 从公开搜索 HTML 中去重提取最多五个详情链接，不使用站点私有接口。 */
export function parseJobLinks(html: string, limit = 5): string[] {
  const $ = cheerio.load(html);
  return [
    ...new Set(
      $('a[href]')
        .toArray()
        .flatMap((element) => {
          const url = normalizeJobUrl($(element).attr('href') ?? '');
          return url ? [url] : [];
        })
    )
  ].slice(0, Math.min(100, Math.max(1, limit)));
}

/** 提取原文并排除已下线/过期职位；字体编码不能读取的字段保持缺失，不猜测数字。 */
export function parseJobDetail({
  html,
  url,
  now
}: {
  html: string;
  url: string;
  now: Date;
}): JobListing | undefined {
  const $ = cheerio.load(html);
  $('script,style').remove();
  const root = $('.job-box');
  if (!root.length) return;
  const clean = (value: string) =>
    /[\uE000-\uF8FF]/.test(value) ? '' : value.replace(/\s+/g, ' ').trim();
  const text = root.text().replace(/\s+/g, ' ').trim();
  if (/当前职位已下线|职位已关闭|职位已结束/.test(text)) return;
  const between = (start: string, end: string) => {
    const offset = text.indexOf(start);
    if (offset < 0) return '';
    const rest = text.slice(offset + start.length);
    const endOffset = rest.indexOf(end);
    return clean(endOffset < 0 ? rest : rest.slice(0, endOffset));
  };
  const deadline = between('截止日期：', '工作地点：').match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? '';
  if (deadline && new Date(`${deadline}T23:59:59+08:00`).getTime() < now.getTime()) return;
  if (!text.includes('投个简历')) return;
  const title =
    clean(root.find('.new_job_name').text()) || clean($('title').text().split('实习招聘-')[0]);
  const description = between('职位描述：', '投递要求：').slice(0, 6000);
  if (!title || !description) return;
  const normalizedUrl = normalizeJobUrl(url);
  if (!normalizedUrl) return;
  return {
    id: new URL(normalizedUrl).pathname.split('/').pop() ?? '',
    source: 'shixiseng',
    employmentType: 'internship',
    title,
    company: clean(
      $('title')
        .text()
        .split('实习招聘-')[1]
        ?.replace(/实习生招聘-实习僧$/, '') ?? ''
    ),
    city: clean(root.find('.job_position').text()),
    salary: clean(root.find('.job_money').text()),
    education: clean(root.find('.job_academic').text()),
    schedule: clean(root.find('.job_week,.job_time').text()),
    refreshedAt: clean(root.find('.job_date').text()).match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? '',
    deadline,
    address: between('工作地点：', '收起地图'),
    description,
    url: normalizedUrl,
    reason: ''
  };
}

/** 先发现多关键词与前两页的完整候选链接，再按详情批次读取；不在城市/关键词匹配前截断。 */
export async function searchPublicInternships(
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
  const discovered = new Set<string>();
  const firstPageNonempty = new Set<string>();
  const limit = input.pageSize ?? 20;
  const start = ((input.page ?? 1) - 1) * limit;
  try {
    for (let nativePage = 1; nativePage <= 2; nativePage++) {
      const queries = keywords.filter(
        (keyword) => nativePage === 1 || firstPageNonempty.has(keyword)
      );
      for (let offset = 0; offset < queries.length; offset += 2) {
        budget.throwIfAborted();
        const batch = await Promise.allSettled(
          queries.slice(offset, offset + 2).map(async (keyword) => {
            const url = new URL('/interns', origin);
            url.search = new URLSearchParams({
              keyword,
              city: input.city,
              page: String(nativePage)
            }).toString();
            const html = await readJobSource(
              url,
              AbortSignal.any([budget, AbortSignal.timeout(12000)])
            );
            return { keyword, links: parseJobLinks(html, 100), empty: html.includes('暂无符合') };
          })
        );
        for (const entry of batch) {
          if (entry.status === 'rejected') {
            signal.throwIfAborted();
            result.warnings.push('实习僧有一个检索词或公开页未能读取。');
            continue;
          }
          if (entry.value.links.length || entry.value.empty) result.available = true;
          if (entry.value.links.length) firstPageNonempty.add(entry.value.keyword);
          for (const url of entry.value.links) {
            if (discovered.size < 300) discovered.add(url);
          }
        }
      }
    }
    result.discoveredCount = discovered.size;
    result.hasMore = discovered.size > start + limit;
    const selected = [...discovered].slice(start, start + limit);
    for (let offset = 0; offset < selected.length; offset += 3) {
      budget.throwIfAborted();
      const batch = await Promise.allSettled(
        selected.slice(offset, offset + 3).map(async (url) => {
          const html = await readJobSource(
            url,
            AbortSignal.any([budget, AbortSignal.timeout(8000)])
          );
          return parseJobDetail({ html, url, now: new Date() });
        })
      );
      for (const entry of batch) {
        result.scannedCount++;
        if (entry.status === 'rejected') {
          signal.throwIfAborted();
          result.warnings.push('有一条岗位详情读取失败，本次未将其列为有效结果。');
          continue;
        }
        const job = entry.value;
        if (!job) result.warnings.push('已排除一条下线、过期或无法核实详情的岗位。');
        else if (
          matchesJobLocation(job.city, input.city) &&
          matchesJobDirection(job, input.keyword)
        )
          result.jobs.push(job);
      }
    }
    if (!discovered.size)
      result.warnings.push('实习僧公开页未发现可读取的岗位链接，可能无结果或访问受限。');
  } catch {
    signal.throwIfAborted();
    result.warnings.push(
      '实习僧本次达到检索时间预算或读取失败，已保留核实到的岗位；可重试本批或调整关键词。'
    );
  }
  result.discoveredCount = discovered.size;
  result.hasMore = discovered.size > start + limit;
  return result;
}
