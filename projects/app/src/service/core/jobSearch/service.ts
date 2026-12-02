import type {
  JobListing,
  JobSearchInput,
  JobSearchResult
} from '@fastgpt/global/core/jobSearch/type';
import { searchPublicInternships } from '@fastgpt/service/core/jobSearch/source';
import { searchTencentJobs } from '@fastgpt/service/core/jobSearch/tencent';
import { searchNcssJobs } from '@fastgpt/service/core/jobSearch/ncss';
import { getJobKey, matchesJobFilters } from '@fastgpt/global/core/jobSearch/utils';
import { rankJobResults } from './recommendations';
import { createJobSearchPlan } from './planner';

/** 检索优先于推理；模型不可用时仍返回原始岗位，事实字段始终只取自来源页面。 */
export async function searchJobs(
  input: JobSearchInput,
  signal: AbortSignal
): Promise<JobSearchResult> {
  const kind = input.employmentType ?? 'internship';
  const searchPlan = await createJobSearchPlan(input, signal);
  const plannedInput = { ...input, searchKeywords: searchPlan.keywords };
  const [publicJobs, internships, fulltime] = await Promise.all([
    searchNcssJobs(plannedInput, signal),
    kind !== 'fulltime' ? searchPublicInternships(plannedInput, signal) : undefined,
    kind !== 'internship' ? searchTencentJobs(plannedInput, signal) : undefined
  ]);
  const groups = [publicJobs.jobs, internships?.jobs ?? [], fulltime?.jobs ?? []];
  const combined: JobListing[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < Math.max(...groups.map((jobs) => jobs.length)); index++) {
    for (const job of groups.map((jobs) => jobs[index])) {
      if (!job) continue;
      const key = getJobKey(job);
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(job);
      }
    }
  }
  const now = new Date();
  const jobs = combined.filter(
    (job) =>
      !(input.keyword.includes('实习') && job.employmentType === 'fulltime') &&
      matchesJobFilters(job, { filters: input.filters, now: now })
  );
  const sourceResults = [publicJobs, internships, fulltime].filter(
    (source) => source !== undefined
  );
  const warnings = sourceResults.flatMap((source) => source.warnings);
  const result: JobSearchResult = {
    jobs,
    searchPlan,
    checkedAt: now.toISOString(),
    warnings: [
      `本次为详情第${input.page ?? 1}批，每个来源最多核对${input.pageSize ?? 20}条。已做关键词拓展与有界多页发现，但不代表完整岗位库。`,
      'BOSS 尚未接入，本次结果不包含 BOSS 检索数据。',
      '页面显示可投递不代表企业仍在招聘；请核对原站刷新日期和岗位状态。',
      ...warnings
    ],
    modelStatus: jobs.length ? 'unavailable' : 'not_needed',
    page: input.page ?? 1,
    hasMore: sourceResults.some((source) => source.hasMore),
    scannedCount: sourceResults.reduce((total, source) => total + source.scannedCount, 0),
    filteredCount: combined.length - jobs.length,
    discoveredCount: sourceResults.reduce(
      (total, source) => total + (source.discoveredCount ?? 0),
      0
    ),
    sources: [
      {
        source: 'ncss',
        status: publicJobs.available ? 'available' : 'unavailable',
        message: '国家大学生就业服务平台，多企业就业与实习岗位，逐条核实地点与类型'
      },
      {
        source: 'shixiseng',
        status: !internships ? 'skipped' : internships.available ? 'available' : 'unavailable',
        message: '实习僧公开实习岗位'
      },
      {
        source: 'tencent',
        status: !fulltime ? 'skipped' : fulltime.available ? 'available' : 'unavailable',
        message: '腾讯官方全职岗位，未公布的薪资保持空缺'
      },
      {
        source: 'boss',
        status: 'not_connected',
        message: '尚无已验证可用的数据接口，未执行 BOSS 检索'
      }
    ]
  };
  return rankJobResults({ input, result, signal });
}
