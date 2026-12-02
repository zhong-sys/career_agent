import { beforeEach, expect, it, vi } from 'vitest';
import { attachJobKnowledge } from '@fastgpt/service/core/jobSearch/rag/knowledge';
import { jobKnowledgeCache } from '@fastgpt/dal/redis/caches/jobKnowledge';
import { jobRagEvaluationJobs } from '../../../../../../packages/service/test/core/jobSearch/rag/fixtures';
vi.mock('@fastgpt/dal/redis/caches/jobKnowledge', () => ({
  jobKnowledgeCache: { create: vi.fn() }
}));
const result = {
  jobs: jobRagEvaluationJobs,
  warnings: [],
  checkedAt: new Date().toISOString(),
  modelStatus: 'completed' as const
};
const options = {
  actor: { teamId: 'team-a', tmbId: 'member-a' },
  result,
  conditions: { city: '苏州', keyword: 'agent' }
};
beforeEach(() => vi.resetAllMocks());
it('creates the snapshot from server results with authenticated ownership and honest index state', async () => {
  const response = await attachJobKnowledge(options);
  expect(response.jobs).toBe(result.jobs);
  expect(response.knowledge).toMatchObject({
    jobCount: 6,
    mode: 'lexical',
    coverage: 'latest_batch'
  });
  const entry = vi.mocked(jobKnowledgeCache.create).mock.calls[0][0];
  expect(entry.actor).toEqual(options.actor);
  expect(entry.vectors).toBeUndefined();
  expect(Date.parse(entry.expiresAt) - Date.parse(entry.createdAt)).toBe(8 * 3600000);
});
it('preserves job search results if the cache fails and does not create an empty index', async () => {
  vi.mocked(jobKnowledgeCache.create).mockRejectedValue(new Error('cache unavailable'));
  const response = await attachJobKnowledge(options);
  expect(response.jobs).toBe(result.jobs);
  expect(response.knowledge).toBeUndefined();
  expect(response.warnings.join()).toContain('快照暂未保存');
  vi.mocked(jobKnowledgeCache.create).mockClear();
  await attachJobKnowledge({ ...options, result: { ...result, jobs: [] } });
  expect(jobKnowledgeCache.create).not.toHaveBeenCalled();
});
