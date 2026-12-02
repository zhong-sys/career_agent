import { describe, expect, it } from 'vitest';
import type { SavedJob } from '@fastgpt/global/core/jobSearch/type';
import {
  readSavedJobs,
  savedJobsKey,
  savedJobsToCsv,
  updateSavedJobs
} from '@/web/jobSearch/storage';

const entry: SavedJob = {
  job: {
    id: 'inn_one',
    title: '前端',
    company: '示例',
    city: '杭州',
    salary: '150-300/天',
    education: '本科',
    schedule: '5天／周',
    description: '前端开发',
    address: '',
    refreshedAt: '2026-11-18',
    deadline: '',
    url: 'https://www.shixiseng.com/intern/inn_one',
    reason: ''
  },
  notes: '周一联系',
  status: 'interview',
  savedAt: '2026-11-30T06:00:00.000Z',
  updatedAt: '2026-11-30T06:00:00.000Z'
};
const makeStorage = () => {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    }
  };
};
describe('local job records', () => {
  it('saves verified public employment jobs without rejecting the newly supported source', () => {
    const storage = makeStorage();
    const key = savedJobsKey('public-source-owner');
    const saved = {
      ...entry,
      job: {
        ...entry.job,
        source: 'ncss' as const,
        url: 'https://www.ncss.cn/student/jobs/officialOne/detail.html'
      }
    };
    expect(updateSavedJobs({ storage, key, apply: () => [saved] }).error).toBe('');
    expect(readSavedJobs(storage, key).entries[0].job.source).toBe('ncss');
  });
  it('preserves browser summary and unknown employment type when saving and exporting BOSS jobs', () => {
    const storage = makeStorage();
    const key = savedJobsKey('owner');
    const boss = {
      ...entry,
      job: {
        ...entry.job,
        source: 'boss' as const,
        employmentType: 'unknown' as const,
        detailLevel: 'summary' as const,
        url: 'https://www.zhipin.com/job_detail/abc123.html'
      }
    };
    expect(updateSavedJobs({ storage, key, apply: () => [boss] }).error).toBe('');
    expect(readSavedJobs(storage, key).entries[0].job).toEqual(boss.job);
    expect(savedJobsToCsv([boss])).toContain('类型待核对');
  });
  it('isolates owners, persists status and notes, and merges against the latest saved value', () => {
    const storage = makeStorage();
    const one = savedJobsKey('account-one:team-one');
    const two = savedJobsKey('account-two:team-one');
    expect(one).not.toBe(two);
    updateSavedJobs({ storage, key: one, apply: () => [entry] });
    expect(readSavedJobs(storage, one).entries[0]).toMatchObject({
      notes: '周一联系',
      status: 'interview'
    });
    expect(readSavedJobs(storage, two).entries).toEqual([]);
    updateSavedJobs({
      storage,
      key: one,
      apply: (latest) => [
        ...latest,
        {
          ...entry,
          job: { ...entry.job, id: 'inn_two', url: 'https://www.shixiseng.com/intern/inn_two' }
        }
      ]
    });
    updateSavedJobs({
      storage,
      key: one,
      apply: (latest) =>
        latest.map((item) => (item.job.id === 'inn_one' ? { ...item, notes: '周二面试' } : item))
    });
    expect(readSavedJobs(storage, one).entries).toHaveLength(2);
  });
  it('does not overwrite malformed or unsafe records', () => {
    const storage = makeStorage();
    const key = savedJobsKey('user');
    storage.setItem(key, 'broken json');
    const state = updateSavedJobs({ storage, key, apply: () => [] });
    expect(state.writable).toBe(false);
    expect(storage.getItem(key)).toBe('broken json');
    storage.setItem(
      key,
      JSON.stringify({
        version: 1,
        entries: [{ ...entry, job: { ...entry.job, url: 'javascript:alert(1)' } }]
      })
    );
    expect(readSavedJobs(storage, key).writable).toBe(false);
  });
  it('preserves prior records when browser storage is full', () => {
    const storage = makeStorage();
    const key = savedJobsKey('user');
    storage.setItem(key, JSON.stringify({ version: 1, entries: [entry] }));
    const blocked = {
      getItem: storage.getItem,
      setItem: () => {
        throw new Error('QuotaExceededError');
      }
    };
    const result = updateSavedJobs({ storage: blocked, key, apply: () => [] });
    expect(result.entries).toEqual([entry]);
    expect(result.error).not.toBe('');
    expect(readSavedJobs(storage, key).entries).toEqual([entry]);
  });
  it('exports quoted multiline CSV and neutralizes spreadsheet formulas', () => {
    const csv = savedJobsToCsv([{ ...entry, notes: '=HYPERLINK("bad")\n第二行' }]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain('""bad""');
    expect(csv).toContain('第二行');
    expect(csv).toContain('https://www.shixiseng.com/intern/inn_one');
  });
});
