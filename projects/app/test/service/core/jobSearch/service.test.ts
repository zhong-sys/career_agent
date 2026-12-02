import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobListing } from '@fastgpt/global/core/jobSearch/type';
import { searchJobs } from '@/service/core/jobSearch/service';
import { applyJobRecommendations } from '@/service/core/jobSearch/recommendations';
import { searchPublicInternships } from '@fastgpt/service/core/jobSearch/source';
import { searchTencentJobs } from '@fastgpt/service/core/jobSearch/tencent';
import { searchNcssJobs } from '@fastgpt/service/core/jobSearch/ncss';
import { createJobSearchPlan } from '@/service/core/jobSearch/planner';

const { modelConfig } = vi.hoisted(() => {
  const modelConfig: { JOB_SEARCH_MODEL_BASE_URL?: string; JOB_SEARCH_MODEL_NAME?: string } = {};
  return { modelConfig };
});
vi.mock('@fastgpt/service/env', async (importOriginal) => ({
  ...(await importOriginal()),
  serviceEnv: modelConfig
}));
vi.mock('@fastgpt/service/core/jobSearch/source', () => ({ searchPublicInternships: vi.fn() }));
vi.mock('@fastgpt/service/core/jobSearch/tencent', () => ({ searchTencentJobs: vi.fn() }));
vi.mock('@fastgpt/service/core/jobSearch/ncss', () => ({ searchNcssJobs: vi.fn() }));
vi.mock('@/service/core/jobSearch/planner', () => ({ createJobSearchPlan: vi.fn() }));

const sourceResult = (jobs: JobListing[]) => ({
  jobs,
  warnings: [],
  available: true,
  hasMore: false,
  scannedCount: jobs.length
});

const job: JobListing = {
  id: 'inn_one',
  title: '前端实习生',
  company: '示例科技',
  city: '杭州',
  salary: '150-300/天',
  education: '本科',
  schedule: '5天／周',
  description: '负责前端开发',
  address: '杭州',
  refreshedAt: '2026-11-18',
  deadline: '2026-12-31',
  url: 'https://www.shixiseng.com/intern/inn_one',
  reason: ''
};

describe('job recommendations', () => {
  beforeEach(() => {
    vi.mocked(createJobSearchPlan).mockResolvedValue({
      keywords: ['前端'],
      origin: 'rules',
      summary: '规则'
    });
    vi.mocked(searchNcssJobs).mockReset().mockResolvedValue(sourceResult([]));
    modelConfig.JOB_SEARCH_MODEL_BASE_URL = undefined;
    modelConfig.JOB_SEARCH_MODEL_NAME = undefined;
    vi.unstubAllGlobals();
    vi.mocked(searchTencentJobs).mockReset().mockResolvedValue(sourceResult([]));
    vi.mocked(searchPublicInternships).mockReset().mockResolvedValue(sourceResult([]));
  });
  it('keeps source facts even if the model tries to rewrite salary', () => {
    const result = applyJobRecommendations([job], {
      recommendations: [{ id: job.id, reason: '城市与岗位方向符合', salary: '99999/天' }]
    });
    expect(result[0]).toEqual({ ...job, reason: '城市与岗位方向符合' });
    expect(job.reason).toBe('');
  });

  it('rejects invented, missing and duplicated jobs', () => {
    expect(() =>
      applyJobRecommendations([job], { recommendations: [{ id: 'invented', reason: '虚构' }] })
    ).toThrow('JOB_MODEL_UNKNOWN_ID');
    expect(() => applyJobRecommendations([job], { recommendations: [] })).toThrow(
      'JOB_MODEL_INCOMPLETE_RECOMMENDATIONS'
    );
    expect(() =>
      applyJobRecommendations([job, { ...job, id: 'inn_two' }], {
        recommendations: [
          { id: job.id, reason: '一' },
          { id: job.id, reason: '二' }
        ]
      })
    ).toThrow('JOB_MODEL_INCOMPLETE_RECOMMENDATIONS');
  });

  it('returns actual source results with an explicit model-not-configured state', async () => {
    vi.mocked(searchPublicInternships).mockResolvedValue(sourceResult([job]));
    const result = await searchJobs(
      { city: '杭州', keyword: '前端' },
      new AbortController().signal
    );
    expect(result.modelStatus).toBe('unavailable');
    expect(result.jobs).toEqual([job]);
    expect(result.warnings).toContain('尚未配置求职助手本地模型，以下为原始查询结果。');
  });

  it('uses schema-constrained local inference and validates the result', async () => {
    modelConfig.JOB_SEARCH_MODEL_BASE_URL = 'http://127.0.0.1:1235/v1';
    modelConfig.JOB_SEARCH_MODEL_NAME = 'local-test';
    vi.mocked(searchPublicInternships).mockResolvedValue(sourceResult([job]));
    const fetchModel = vi.fn().mockResolvedValue(
      Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({ recommendations: [{ id: job.id, reason: '条件匹配' }] })
            }
          }
        ]
      })
    );
    vi.stubGlobal('fetch', fetchModel);
    const result = await searchJobs(
      { city: '杭州', keyword: '前端' },
      new AbortController().signal
    );
    expect(result.modelStatus).toBe('completed');
    expect(result.jobs[0].reason).toBe('条件匹配');
    const body: unknown = JSON.parse(fetchModel.mock.calls[0][1].body);
    expect(body).toMatchObject({
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'job_recommendations',
          strict: true,
          schema: { properties: { recommendations: { minItems: 1, maxItems: 1 } } }
        }
      }
    });
  });

  it('preserves source jobs when model output contains an unknown job', async () => {
    modelConfig.JOB_SEARCH_MODEL_BASE_URL = 'http://127.0.0.1:1235/v1';
    modelConfig.JOB_SEARCH_MODEL_NAME = 'local-test';
    vi.mocked(searchPublicInternships).mockResolvedValue(sourceResult([job]));
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  recommendations: [{ id: 'invented', reason: '未知岗位' }]
                })
              }
            }
          ]
        })
      )
    );
    const result = await searchJobs(
      { city: '杭州', keyword: '前端' },
      new AbortController().signal
    );
    expect(result.modelStatus).toBe('unavailable');
    expect(result.jobs).toEqual([job]);
  });

  it('queries fulltime sources without accidentally querying internship data', async () => {
    const fulltime: JobListing = {
      ...job,
      id: 'tc_123',
      source: 'tencent',
      employmentType: 'fulltime',
      salary: '',
      url: 'https://careers.tencent.com/zh-cn/jobdesc.html?postId=123'
    };
    vi.mocked(searchTencentJobs).mockResolvedValue(sourceResult([fulltime]));
    const result = await searchJobs(
      { city: '杭州', keyword: '前端', employmentType: 'fulltime' },
      new AbortController().signal
    );
    expect(searchPublicInternships).not.toHaveBeenCalled();
    expect(result.jobs).toEqual([fulltime]);
    expect(result.sources).toContainEqual(
      expect.objectContaining({ source: 'tencent', status: 'available' })
    );
  });
  it('uses the model plan to call real-source adapters while preserving the city and hard filters', async () => {
    vi.mocked(createJobSearchPlan).mockResolvedValue({
      keywords: ['agent', '智能体', '大模型应用'],
      origin: 'model',
      summary: '苏州智能体'
    });
    const input = {
      city: '苏州',
      keyword: 'agent',
      employmentType: 'all' as const,
      filters: { minMonthlySalary: 10000 }
    };
    const result = await searchJobs(input, new AbortController().signal);
    expect(searchNcssJobs).toHaveBeenCalledWith(
      { ...input, searchKeywords: ['agent', '智能体', '大模型应用'] },
      expect.any(AbortSignal)
    );
    expect(result.searchPlan?.origin).toBe('model');
    expect(result.sources).toContainEqual(
      expect.objectContaining({ source: 'ncss', status: 'available' })
    );
  });

  it('applies hard filters before invoking a model and reports exclusions', async () => {
    vi.mocked(searchPublicInternships).mockResolvedValue(sourceResult([job]));
    const result = await searchJobs(
      { city: '杭州', keyword: '前端', filters: { minDailySalary: 200 } },
      new AbortController().signal
    );
    expect(result.jobs).toEqual([]);
    expect(result.filteredCount).toBe(1);
    expect(result.modelStatus).toBe('not_needed');
  });
  it('reports BOSS as disconnected without supplying an external search workflow', async () => {
    const result = await searchJobs(
      { city: '苏州', keyword: 'agent', employmentType: 'all' },
      new AbortController().signal
    );
    expect(result.sources).toContainEqual({
      source: 'boss',
      status: 'not_connected',
      message: '尚无已验证可用的数据接口，未执行 BOSS 检索'
    });
    expect(result).not.toHaveProperty('bossSearchUrl');
    expect(result.sources?.some((source) => 'url' in source)).toBe(false);
  });
});
