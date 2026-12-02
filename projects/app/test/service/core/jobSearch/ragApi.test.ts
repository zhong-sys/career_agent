import { EventEmitter } from 'node:events';
import { beforeEach, expect, it, vi } from 'vitest';
import handler from '@/pages/api/core/jobSearch/ask';
import { authCert } from '@fastgpt/service/support/permission/auth/common';
import { runJobKnowledgeWorkflow } from '@fastgpt/service/core/jobSearch/rag/workflow';
vi.mock('@/service/middleware/entry', () => ({ NextAPI: (fn: unknown) => fn }));
vi.mock('@fastgpt/service/support/permission/auth/common', () => ({ authCert: vi.fn() }));
vi.mock('@fastgpt/service/core/jobSearch/rag/workflow', () => ({
  runJobKnowledgeWorkflow: vi.fn()
}));
vi.mock('@fastgpt/service/core/jobSearch/modelLease', () => ({
  withJobModelLease: ({ signal, fn }: any) => fn(signal)
}));
const id = 'f509b950-9175-4fd6-b5ea-b99cc92675f1';
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(authCert).mockResolvedValue({ teamId: 'real-team', tmbId: 'real-member' } as any);
});
it('does not access a knowledge snapshot without authentication', async () => {
  vi.mocked(authCert).mockRejectedValue(new Error('AUTH_REQUIRED'));
  await expect(
    handler(
      { method: 'POST', body: { knowledgeId: id, question: 'Python 岗位' } } as any,
      new EventEmitter() as any
    )
  ).rejects.toThrow('AUTH_REQUIRED');
  expect(runJobKnowledgeWorkflow).not.toHaveBeenCalled();
});
it('takes identity from authentication rather than client-supplied actor fields', async () => {
  const result = {
    knowledge: {
      id,
      jobCount: 1,
      chunkCount: 1,
      expiresAt: new Date(Date.now() + 10000).toISOString(),
      mode: 'lexical' as const,
      truncated: false,
      coverage: 'latest_batch' as const
    },
    plan: { tool: 'hybrid_search' as const, query: 'Python', jobIds: [] },
    status: 'insufficient_evidence' as const,
    answer: '没有证据',
    points: [],
    retrieval: { mode: 'lexical' as const, reranked: false, hits: [] },
    trace: [],
    warnings: []
  };
  vi.mocked(runJobKnowledgeWorkflow).mockResolvedValue(result);
  const response = Object.assign(new EventEmitter(), { writableEnded: false });
  await expect(
    handler(
      {
        method: 'POST',
        body: {
          knowledgeId: id,
          question: 'Python 岗位',
          actor: { teamId: 'other-team', tmbId: 'other-member' }
        }
      } as any,
      response as any
    )
  ).resolves.toEqual(result);
  expect(runJobKnowledgeWorkflow).toHaveBeenCalledWith({
    actor: { teamId: 'real-team', tmbId: 'real-member' },
    input: { knowledgeId: id, question: 'Python 岗位' },
    signal: expect.any(AbortSignal)
  });
  expect(response.listenerCount('close')).toBe(0);
});
