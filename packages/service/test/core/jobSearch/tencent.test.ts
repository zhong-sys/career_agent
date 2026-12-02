import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseTencentJob, searchTencentJobs } from '../../../core/jobSearch/tencent';
import { readJobSource } from '../../../core/jobSearch/http';

vi.mock('../../../core/jobSearch/http', () => ({ readJobSource: vi.fn() }));
const post = {
  PostId: '123456',
  RecruitPostName: '前端开发',
  LocationName: '深圳',
  Responsibility: '开发前端页面',
  Requirement: '本科及以上学历，掌握 React',
  LastUpdateTime: '2026年11月12日',
  RequireWorkYearsName: '三年以上工作经验',
  IsValid: true
};

beforeEach(() => vi.clearAllMocks());
describe('Tencent official source', () => {
  it('keeps actual duties and experience without inventing undisclosed salary', () => {
    expect(parseTencentJob(post)).toMatchObject({
      source: 'tencent',
      employmentType: 'fulltime',
      city: '深圳',
      salary: '',
      experience: '三年以上工作经验',
      education: '本科及以上学历',
      refreshedAt: '2026-11-12',
      url: 'https://careers.tencent.com/zh-cn/jobdesc.html?postId=123456'
    });
    expect(parseTencentJob({ ...post, IsValid: false })).toBeUndefined();
    expect(parseTencentJob({ ...post, RecruitPostName: '前端实习生' })).toBeUndefined();
  });
  it('fetches only valid jobs in the requested city and preserves real pagination', async () => {
    vi.mocked(readJobSource).mockImplementation(async (url) =>
      new URL(url).pathname.endsWith('/Query')
        ? JSON.stringify({
            Code: 200,
            Data: { Count: 12, Posts: [post, { ...post, PostId: '654321', LocationName: '北京' }] }
          })
        : JSON.stringify({ Code: 200, Data: post })
    );
    const result = await searchTencentJobs(
      { city: '深圳', keyword: '前端', pageSize: 5 },
      new AbortController().signal
    );
    expect(result.jobs).toHaveLength(1);
    expect(result.hasMore).toBe(false);
    expect(result.available).toBe(true);
    expect(readJobSource).toHaveBeenCalledTimes(4);
  });
  it('does not return mismatched detail IDs or hide source failure as a successful empty search', async () => {
    vi.mocked(readJobSource).mockImplementation(async (url) =>
      new URL(url).pathname.endsWith('/Query')
        ? JSON.stringify({ Code: 200, Data: { Count: 1, Posts: [post] } })
        : JSON.stringify({ Code: 200, Data: { ...post, PostId: '654321' } })
    );
    const result = await searchTencentJobs(
      { city: '深圳', keyword: '前端' },
      new AbortController().signal
    );
    expect(result.jobs).toEqual([]);
    expect(result.warnings).toContain('腾讯有一条岗位详情未能核实，本次已跳过。');
    vi.mocked(readJobSource).mockRejectedValue(new Error('network'));
    const failed = await searchTencentJobs(
      { city: '深圳', keyword: '前端' },
      new AbortController().signal
    );
    expect(failed.available).toBe(false);
    expect(failed.warnings).toContain('腾讯有一个检索词或公开页未能读取。');
  });
  it('finds target-city jobs beyond the old first-five cap and reads the next detail batch', async () => {
    const posts = Array.from({ length: 12 }, (_, index) => ({
      ...post,
      PostId: String(100000 + index),
      LocationName: index < 8 ? '北京' : '杭州'
    }));
    vi.mocked(readJobSource).mockImplementation(async (url) => {
      const parsed = new URL(url);
      return JSON.stringify(
        parsed.pathname.endsWith('/Query')
          ? { Code: 200, Data: { Count: posts.length, Posts: posts } }
          : {
              Code: 200,
              Data: posts.find((post) => post.PostId === parsed.searchParams.get('postId'))
            }
      );
    });
    const input = { city: '杭州', keyword: '前端工程师', pageSize: 2 };
    const first = await searchTencentJobs(input, new AbortController().signal);
    const second = await searchTencentJobs({ ...input, page: 2 }, new AbortController().signal);
    expect(first.jobs.map((job) => job.id)).toEqual(['tc_100008', 'tc_100009']);
    expect(second.jobs.map((job) => job.id)).toEqual(['tc_100010', 'tc_100011']);
    expect(first.discoveredCount).toBe(4);
    expect(first.hasMore).toBe(true);
    expect(second.hasMore).toBe(false);
  });
});
