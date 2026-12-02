import { describe, expect, it } from 'vitest';
import { normalizeJobUrl, parseJobLinks, parseJobDetail } from '../../../core/jobSearch/source';

const url = 'https://www.shixiseng.com/intern/inn_example';
const now = new Date('2026-11-30T06:00:00Z');
const html = (notice = '', deadline = '2026-12-31', salary = '150-300/天') => `
  <title>前端实习生实习招聘-示例科技实习生招聘-实习僧</title>
  <main class="job-box"><header>
    <h1 class="new_job_name">前端实习生</h1><p class="job_date">2026-11-18 刷新</p>
    <span class="job_position">杭州</span><span class="job_money">${salary}</span>
    <span class="job_academic">本科</span><span class="job_week">5天／周</span>
  </header>${notice}<button>投个简历</button>
  <section>职位描述：负责 React 前端开发。投递要求：简历要求：中文
  截止日期：${deadline} 工作地点：杭州市西湖区 收起地图</section></main>`;

describe('public internship source', () => {
  it('keeps source facts and canonical detail URLs', () => {
    expect(parseJobDetail({ html: html(), url, now })).toMatchObject({
      id: 'inn_example',
      title: '前端实习生',
      company: '示例科技',
      city: '杭州',
      salary: '150-300/天',
      description: '负责 React 前端开发。',
      deadline: '2026-12-31',
      address: '杭州市西湖区',
      refreshedAt: '2026-11-18',
      reason: ''
    });
  });

  it('excludes offline and expired jobs even when a submit button remains', () => {
    expect(parseJobDetail({ html: html('当前职位已下线'), url, now })).toBeUndefined();
    expect(parseJobDetail({ html: html('', '2026-11-29'), url, now })).toBeUndefined();
    expect(parseJobDetail({ html: html('', '2026-11-30'), url, now })).toBeDefined();
  });

  it('does not guess unreadable salary or treat verification pages as jobs', () => {
    expect(
      parseJobDetail({ html: html('', '2026-12-31', '\ue123-\ue456/天'), url, now })?.salary
    ).toBe('');
    expect(parseJobDetail({ html: '<h1>请完成访问验证</h1>', url, now })).toBeUndefined();
  });

  it('deduplicates links and rejects external hosts and unrelated paths', () => {
    expect(
      parseJobLinks(`<a href="${url}?from=search">one</a><a href="${url}">two</a>
      <a href="https://example.com/intern/inn_other">external</a><a href="/intern/inn_next">next</a>`)
    ).toEqual([url, 'https://www.shixiseng.com/intern/inn_next']);
    expect(normalizeJobUrl('https://www.shixiseng.com.evil.test/intern/inn_other')).toBeUndefined();
    expect(normalizeJobUrl('javascript:alert(1)')).toBeUndefined();
  });
});
