import { EventEmitter } from 'node:events';
import { beforeEach, expect, it, vi } from 'vitest';
import handler from '@/pages/api/core/jobSearch/search';
import { authCert } from '@fastgpt/service/support/permission/auth/common';
import { searchJobs } from '@/service/core/jobSearch/service';
import { attachJobKnowledge } from '@fastgpt/service/core/jobSearch/rag/knowledge';
vi.mock('@/service/middleware/entry', () => ({ NextAPI: (fn: unknown) => fn }));
vi.mock('@fastgpt/service/support/permission/auth/common', () => ({ authCert: vi.fn() }));
vi.mock('@/service/core/jobSearch/service', () => ({ searchJobs: vi.fn() }));
vi.mock('@fastgpt/service/core/jobSearch/rag/knowledge', () => ({ attachJobKnowledge: vi.fn() }));
vi.mock('@fastgpt/service/core/jobSearch/modelLease', () => ({
  withJobModelLease: ({ signal, fn }: any) => fn(signal)
}));
beforeEach(() => vi.resetAllMocks());
it('does not query or index for unauthenticated requests', async () => {
  vi.mocked(authCert).mockRejectedValue(new Error('AUTH_REQUIRED'));
  await expect(
    handler(
      { method: 'POST', body: { city: '苏州', keyword: 'agent' } } as any,
      new EventEmitter() as any
    )
  ).rejects.toThrow('AUTH_REQUIRED');
  expect(searchJobs).not.toHaveBeenCalled();
  expect(attachJobKnowledge).not.toHaveBeenCalled();
});
it('indexes only server-returned jobs with authenticated identity, ignoring forged client facts', async () => {
  vi.mocked(authCert).mockResolvedValue({ teamId: 'real-team', tmbId: 'real-member' } as any);
  const result = {
    jobs: [],
    warnings: [],
    checkedAt: new Date().toISOString(),
    modelStatus: 'not_needed' as const
  };
  vi.mocked(searchJobs).mockResolvedValue(result);
  vi.mocked(attachJobKnowledge).mockImplementation(async ({ result }) => result);
  const res = Object.assign(new EventEmitter(), { writableEnded: false });
  await handler(
    {
      method: 'POST',
      body: {
        city: '苏州',
        keyword: 'agent',
        jobs: [{ title: '伪造岗位' }],
        actor: { teamId: 'other', tmbId: 'other' }
      }
    } as any,
    res as any
  );
  expect(searchJobs).toHaveBeenCalledWith(
    { city: '苏州', keyword: 'agent' },
    expect.any(AbortSignal)
  );
  expect(attachJobKnowledge).toHaveBeenCalledWith({
    actor: { teamId: 'real-team', tmbId: 'real-member' },
    result,
    conditions: { city: '苏州', keyword: 'agent' }
  });
  expect(res.listenerCount('close')).toBe(0);
});
