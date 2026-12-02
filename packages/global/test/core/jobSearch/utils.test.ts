import { describe, expect, it } from 'vitest';
import {
  getJobAgeDays,
  matchesJobFilters,
  matchesJobLocation,
  parseJobSalary,
  buildJobKeywords,
  matchesJobKeyword,
  matchesJobDirection
} from '../../../core/jobSearch/utils';
import { JobSearchInputSchema, type JobListing } from '../../../core/jobSearch/type';

const now = new Date('2026-11-30T06:00:00Z');
const job: JobListing = {
  id: 'inn_one',
  title: '前端',
  company: '示例',
  city: '杭州',
  salary: '150-300/天',
  education: '本科及以上',
  schedule: '5天／周 实习3个月',
  description: '前端开发',
  address: '',
  refreshedAt: '2026-11-18',
  deadline: '',
  url: 'https://www.shixiseng.com/intern/inn_one',
  reason: ''
};

describe('job conditions', () => {
  it('rejects Agent marketing roles while retaining development and unrelated role queries', () => {
    expect(
      matchesJobDirection(
        { title: '微信AI智能体市场推广实习生', description: '推广AI工具与智能体' },
        'agent'
      )
    ).toBe(false);
    expect(
      matchesJobDirection({ title: 'Insurance Agent', description: 'Sales agent' }, 'agent')
    ).toBe(false);
    expect(
      matchesJobDirection({ title: 'Agent应用开发工程师', description: '开发RAG和智能体' }, 'agent')
    ).toBe(true);
    expect(
      matchesJobDirection({ title: '智能体运营实习生', description: '智能体' }, '智能体运营')
    ).toBe(true);
  });
  it('expands role names without losing required skills or matching Java as JavaScript', () => {
    expect(buildJobKeywords('前端开发实习生')).toEqual(['前端开发实习生', '前端', 'web前端']);
    expect(matchesJobKeyword('负责 Web 前端页面开发', '前端开发工程师')).toBe(true);
    expect(matchesJobKeyword('负责 JavaScript 前端', 'Java')).toBe(false);
    expect(matchesJobKeyword('React 前端开发', 'React 前端')).toBe(true);
    expect(matchesJobKeyword('Vue 前端开发', 'React 前端')).toBe(false);
    expect(matchesJobKeyword('C++ 工程师', 'C++')).toBe(true);
    expect(buildJobKeywords('agent')).toEqual(['agent', '智能体', '大模型应用']);
    expect(matchesJobKeyword('AI智能体研发工程师', 'agent')).toBe(true);
    expect(matchesJobKeyword('大模型应用开发', 'Agent')).toBe(true);
    expect(matchesJobKeyword('Insurance agent sales', '前端')).toBe(false);
  });
  it('parses daily and monthly salary without converting units or annual bonuses', () => {
    expect(parseJobSalary('150-300/天')).toEqual({ minimum: 150, maximum: 300, unit: 'day' });
    expect(parseJobSalary('10-15K·14薪')).toEqual({
      minimum: 10000,
      maximum: 15000,
      unit: 'month'
    });
    expect(parseJobSalary('1.5-2万/月')).toEqual({ minimum: 15000, maximum: 20000, unit: 'month' });
    expect(parseJobSalary('薪资面议')).toBeUndefined();
    expect(parseJobSalary('\ue123/天')).toBeUndefined();
    expect(parseJobSalary('300-150/天')).toBeUndefined();
  });
  it('filters salary by the lower bound and keeps unreported fields only by explicit policy', () => {
    expect(matchesJobFilters(job, { filters: { minDailySalary: 200 }, now: now })).toBe(false);
    expect(matchesJobFilters(job, { filters: { minDailySalary: 150 }, now: now })).toBe(true);
    expect(
      matchesJobFilters(
        { ...job, salary: '' },
        { filters: { minDailySalary: 150, includeUnknown: false }, now: now }
      )
    ).toBe(false);
    expect(
      matchesJobFilters(
        { ...job, salary: '' },
        { filters: { minDailySalary: 150, includeUnknown: true }, now: now }
      )
    ).toBe(true);
    expect(
      matchesJobFilters(
        { ...job, salary: '10-15K/月' },
        { filters: { minMonthlySalary: 12000 }, now: now }
      )
    ).toBe(false);
  });
  it('compares education and availability without applying internship schedule to fulltime jobs', () => {
    expect(matchesJobFilters(job, { filters: { education: 'college' }, now: now })).toBe(false);
    expect(matchesJobFilters(job, { filters: { education: 'master' }, now: now })).toBe(true);
    expect(matchesJobFilters(job, { filters: { availableDaysPerWeek: 3 }, now: now })).toBe(false);
    expect(matchesJobFilters(job, { filters: { availableMonths: 2 }, now: now })).toBe(false);
    expect(
      matchesJobFilters(
        { ...job, employmentType: 'fulltime' },
        { filters: { availableDaysPerWeek: 3, availableMonths: 2 }, now: now }
      )
    ).toBe(true);
  });
  it('handles missing, invalid, future and old refresh dates honestly', () => {
    expect(getJobAgeDays('2026-11-18', now)).toBe(12);
    expect(getJobAgeDays('2026-02-30', now)).toBeUndefined();
    expect(getJobAgeDays('2027-01-01', now)).toBeUndefined();
    expect(matchesJobFilters(job, { filters: { maxAgeDays: 7 }, now: now })).toBe(false);
    expect(matchesJobFilters(job, { filters: { maxAgeDays: 30 }, now: now })).toBe(true);
    expect(
      matchesJobFilters(
        { ...job, refreshedAt: '' },
        { filters: { maxAgeDays: 30, includeUnknown: false }, now: now }
      )
    ).toBe(false);
  });
  it('matches independent city names and supports nationwide queries', () => {
    expect(matchesJobLocation('深圳、上海', '上海市')).toBe(true);
    expect(matchesJobLocation('南京', '北京')).toBe(false);
    expect(matchesJobLocation('深圳', '全国')).toBe(true);
  });
  it('preserves old queries and rejects invalid new filter bounds', () => {
    expect(JobSearchInputSchema.parse({ city: '杭州', keyword: '前端' })).toEqual({
      city: '杭州',
      keyword: '前端'
    });
    expect(JobSearchInputSchema.safeParse({ city: '杭州', keyword: '前端', page: 0 }).success).toBe(
      false
    );
    expect(
      JobSearchInputSchema.safeParse({
        city: '杭州',
        keyword: '前端',
        filters: { availableDaysPerWeek: 8 }
      }).success
    ).toBe(false);
  });
});
