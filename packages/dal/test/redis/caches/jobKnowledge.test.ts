import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JobKnowledgeCache, type JobKnowledgeEntry } from '../../../redis/caches/jobKnowledge';
describe('job knowledge cache tenant boundary', () => {
  const actor = { teamId: 'team-a', tmbId: 'member-a' };
  const makeEntry = (): JobKnowledgeEntry => ({
    version: 1,
    id: 'f509b950-9175-4fd6-b5ea-b99cc92675f1',
    actor,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 8 * 3600000).toISOString(),
    conditions: { city: '苏州', keyword: 'agent' },
    jobs: [
      {
        id: 'job1',
        title: '测试岗位',
        company: '合成企业',
        city: '苏州',
        salary: '',
        education: '',
        schedule: '',
        description: '测试知识',
        address: '',
        refreshedAt: '',
        deadline: '',
        url: 'https://example.com/job1',
        reason: ''
      }
    ],
    chunks: [{ id: 'a'.repeat(24), jobId: 'job1', text: '测试知识', order: 0 }],
    truncated: false,
    turns: []
  });
  let values: Map<string, string>;
  let redis: {
    get: ReturnType<typeof vi.fn>;
    set: ReturnType<typeof vi.fn>;
    setIfAbsent: ReturnType<typeof vi.fn>;
  };
  let cache: JobKnowledgeCache;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T00:00:00Z'));
    values = new Map();
    redis = {
      get: vi.fn(async (key: string) => values.get(key) ?? null),
      set: vi.fn(async ({ key, value }) => {
        values.set(key, value);
      }),
      setIfAbsent: vi.fn(async ({ key, value }) => {
        if (values.has(key)) return false;
        values.set(key, value);
        return true;
      })
    };
    cache = new JobKnowledgeCache(redis as any);
  });
  afterEach(() => vi.useRealTimers());
  it('isolates users and teams in physical identity and validates embedded ownership', async () => {
    const entry = makeEntry();
    await cache.create(entry);
    expect((await cache.get({ actor, id: entry.id }))?.jobs).toEqual(entry.jobs);
    expect(
      await cache.get({ actor: { ...actor, tmbId: 'member-b' }, id: entry.id })
    ).toBeUndefined();
    expect(
      await cache.get({ actor: { ...actor, teamId: 'team-b' }, id: entry.id })
    ).toBeUndefined();
    values.set(
      [...values.keys()][0],
      JSON.stringify({ ...entry, actor: { ...actor, tmbId: 'member-b' } })
    );
    expect(await cache.get({ actor, id: entry.id })).toBeUndefined();
  });
  it('prevents duplicate creation and preserves facts and original TTL on state updates', async () => {
    const entry = makeEntry();
    await cache.create(entry);
    await expect(cache.create(entry)).rejects.toThrow('JOB_KNOWLEDGE_EXISTS');
    vi.advanceTimersByTime(2 * 3600000);
    const updated = await cache.update({
      actor,
      id: entry.id,
      state: {
        vectors: [[0.1, 0.2]],
        embeddingModel: 'test-model',
        turns: [{ question: '问', answer: '答' }],
        jobs: []
      } as any
    });
    expect(updated.jobs).toEqual(entry.jobs);
    expect(updated.expiresAt).toBe(entry.expiresAt);
    expect(redis.set.mock.calls[0][0].ttlMs).toBe(6 * 3600000);
  });
  it('does not return corrupt or expired records and refuses invalid vectors', async () => {
    const entry = makeEntry();
    await cache.create(entry);
    vi.advanceTimersByTime(8 * 3600000 + 1);
    expect(await cache.get({ actor, id: entry.id })).toBeUndefined();
    vi.setSystemTime(new Date('2026-12-01T00:00:00Z'));
    await expect(
      cache.update({
        actor,
        id: entry.id,
        state: { vectors: [[0, 0]], embeddingModel: 'bad', turns: [] }
      })
    ).rejects.toThrow();
    values.set([...values.keys()][0], '{invalid-json');
    expect(await cache.get({ actor, id: entry.id })).toBeUndefined();
  });
});
