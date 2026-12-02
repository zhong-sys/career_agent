import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseNcssJob, searchNcssJobs } from '../../../core/jobSearch/ncss';
import { readJobSource } from '../../../core/jobSearch/http';
vi.mock('../../../core/jobSearch/http', () => ({ readJobSource: vi.fn() }));
const city = { name: '苏州市', value: '320500' };
const locations = [city, { name: '昆山市', value: '320583' }];
const post = {
  jobId: 'officialOne',
  jobName: 'AI Agent研发工程师',
  recName: '示例科技',
  degreeName: '本科',
  lowMonthPay: 10,
  highMonthPay: 20,
  updateDate: Date.parse('2026-11-28T02:00:00Z')
};
const html = ({ id = post.jobId, address = '江苏省苏州市', type = '全职' } = {}) =>
  `<div class="job"><ul class="work"><li id="jobName">${post.jobName}</li><li>[${type}]</li></ul><div class="address"><div class="site-tag">${address}</div></div></div><div class="jobdetail-box"><div class="mainContent">${JSON.stringify({ gwzz: '开发AI智能体', rzzg: '掌握Python与RAG', xzfl: '五险一金' })}</div></div><input name="jobId" value="${id}"><span id="realCorpName">示例科技</span><div id="companyNameMap">江苏省苏州市</div>`;
beforeEach(() => vi.clearAllMocks());
describe('public multi-employer NCSS source', () => {
  it('verifies details and keeps monthly salary, duties and actual city', () => {
    expect(
      parseNcssJob({ html: `<input name="jobId" type="hidden">${html()}`, post, city, locations })
    ).toMatchObject({
      source: 'ncss',
      city: '苏州',
      salary: '10-20K/月',
      employmentType: 'fulltime',
      description: '开发AI智能体\n\n掌握Python与RAG\n\n五险一金',
      refreshedAt: '2026-11-28'
    });
    expect(
      parseNcssJob({ html: html({ address: '江苏省昆山市' }), post, city, locations })?.city
    ).toBe('苏州');
  });
  it('does not substitute company city for job location or accept mismatched detail IDs', () => {
    expect(
      parseNcssJob({ html: html({ address: '浙江省杭州市' }), post, city, locations })
    ).toBeUndefined();
    expect(
      parseNcssJob({ html: html({ id: 'differentJob' }), post, city, locations })
    ).toBeUndefined();
    expect(parseNcssJob({ html: '<h1>请完成验证</h1>', post, city, locations })).toBeUndefined();
  });
  it('merges duplicate published facts and ignores the platform fixed pagination count of 200', async () => {
    const posts = [post, { ...post, jobId: 'officialTwo' }];
    vi.mocked(readJobSource).mockImplementation(async (url) => {
      const target = new URL(url);
      if (target.pathname === '/student/code') return JSON.stringify(locations);
      if (target.pathname.endsWith('/ajax/'))
        return JSON.stringify({
          flag: true,
          data: { list: posts, pagenation: { count: 200, total: 10, limit: 20, offset: 1 } }
        });
      return html({ id: target.pathname.split('/')[3] });
    });
    const result = await searchNcssJobs(
      { city: '苏州', keyword: 'agent', employmentType: 'fulltime' },
      new AbortController().signal
    );
    expect(result.jobs).toHaveLength(1);
    expect(result.available).toBe(true);
    expect(result.discoveredCount).toBe(2);
    expect(result.hasMore).toBe(false);
    expect(result.scannedCount).toBe(2);
  });
  it('keeps source failures distinct from a successful empty result and propagates cancellation', async () => {
    vi.mocked(readJobSource).mockRejectedValue(new Error('network'));
    const result = await searchNcssJobs(
      { city: '苏州', keyword: 'agent' },
      new AbortController().signal
    );
    expect(result.available).toBe(false);
    expect(result.warnings.length).toBeGreaterThan(0);
    const controller = new AbortController();
    controller.abort();
    await expect(
      searchNcssJobs({ city: '苏州', keyword: 'agent' }, controller.signal)
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('preserves the first page when the next public search page fails', async () => {
    const posts = Array.from({ length: 20 }, (_, index) => ({ ...post, jobId: `pageOne${index}` }));
    vi.mocked(readJobSource).mockImplementation(async (url) => {
      const target = new URL(url);
      if (target.pathname.endsWith('/ajax/')) {
        if (target.searchParams.get('offset') === '2') throw new Error('page two unavailable');
        return JSON.stringify({ flag: true, data: { list: posts } });
      }
      return html({ id: target.pathname.split('/')[3] });
    });
    const result = await searchNcssJobs(
      { city: '苏州', keyword: 'agent', employmentType: 'fulltime', searchKeywords: ['Agent'] },
      new AbortController().signal
    );
    expect(result.jobs).toHaveLength(1);
    expect(result.scannedCount).toBe(20);
    expect(result.warnings).toContain('公共就业平台后续公开页读取失败，保留前页候选。');
  });
});
