import { EventEmitter } from 'node:events';
import { beforeEach, expect, it, vi } from 'vitest';
import handler from '@/pages/api/core/jobSearch/library/ask';
import { parseHeaderCert } from '@fastgpt/service/support/permission/auth/common';
import { authJobLibrary } from '@/service/core/jobSearch/library/access';
import { searchDatasetForApi } from '@/service/core/dataset/search';
import { answerJobLibrary } from '@fastgpt/service/core/jobSearch/library/answer';
import { jobRagEvaluationJobs } from '../../../../../../packages/service/test/core/jobSearch/rag/fixtures';
const mocks = vi.hoisted(() => ({ findJobs: vi.fn() }));
vi.mock('@/service/middleware/entry', () => ({ NextAPI: (fn: unknown) => fn }));
vi.mock('@fastgpt/service/support/permission/auth/common', () => ({ parseHeaderCert: vi.fn() }));
vi.mock('@/service/core/jobSearch/library/access', () => ({ authJobLibrary: vi.fn() }));
vi.mock('@/service/core/dataset/search', () => ({ searchDatasetForApi: vi.fn() }));
vi.mock('@fastgpt/service/core/jobSearch/library/answer', () => ({ answerJobLibrary: vi.fn() }));
vi.mock('@fastgpt/dal/db/container', async (importOriginal) => {
  const original = await importOriginal<typeof import('@fastgpt/dal/db/container')>();
  return {
    ...original,
    injectRepo: (token: any) =>
      token.name === 'JobLibraryRepository'
        ? { findJobs: mocks.findJobs }
        : original.injectRepo(token)
  };
});
vi.mock('@fastgpt/service/core/jobSearch/modelLease', () => ({
  withJobModelLease: ({ fn, signal }: any) => fn(signal)
}));
const datasetId = '507f1f77bcf86cd799439001';
const collectionId = '507f1f77bcf86cd799439002';
const auth = { teamId: 'real-team', tmbId: 'real-member', isRoot: false, apikey: '' };
const run = () =>
  handler(
    {
      method: 'POST',
      body: { datasetId, question: 'Python岗位', teamId: 'forged-team', tmbId: 'forged-member' }
    } as any,
    new EventEmitter() as any
  );
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseHeaderCert).mockResolvedValue(auth as any);
  vi.mocked(authJobLibrary).mockResolvedValue({} as any);
  vi.mocked(searchDatasetForApi).mockResolvedValue({
    list: [
      { id: 'native-chunk', collectionId, q: '使用 Python 构建 RAG', a: '' },
      {
        id: 'foreign-chunk',
        collectionId: '507f1f77bcf86cd799439003',
        q: '不属于本人元数据的内容',
        a: ''
      }
    ],
    meta: { searchMode: 'mixedRecall', durationMs: 15 }
  } as any);
  mocks.findJobs.mockResolvedValue([
    { _id: collectionId, metadata: { jobAssistant: { job: jobRagEvaluationJobs[0] } } }
  ]);
  vi.mocked(answerJobLibrary).mockResolvedValue({
    datasetId,
    status: 'insufficient_evidence',
    answer: '证据不足',
    points: [],
    recallCount: 1,
    searchMode: 'mixedRecall',
    durationMs: 10,
    warnings: []
  });
});
it('rejects anonymous and unauthorized callers before any native recall', async () => {
  vi.mocked(parseHeaderCert).mockRejectedValueOnce(new Error('AUTH_REQUIRED'));
  await expect(run()).rejects.toThrow('AUTH_REQUIRED');
  vi.mocked(authJobLibrary).mockRejectedValueOnce(new Error('DATASET_DENIED'));
  await expect(run()).rejects.toThrow('DATASET_DENIED');
  expect(searchDatasetForApi).not.toHaveBeenCalled();
});
it('uses authenticated scope and only passes native recalled text with owned metadata to the model', async () => {
  expect((await run()).durationMs).toBe(25);
  expect(searchDatasetForApi).toHaveBeenCalledWith({
    auth,
    params: expect.objectContaining({
      scope: { datasetIds: [datasetId] },
      retrieval: expect.objectContaining({ mode: 'mixedRecall' })
    })
  });
  expect(mocks.findJobs.mock.calls[0][0]).toMatchObject({
    teamId: 'real-team',
    tmbId: 'real-member',
    datasetId
  });
  expect(answerJobLibrary).toHaveBeenCalledWith(
    expect.objectContaining({
      hits: [{ id: 'native-chunk', job: jobRagEvaluationJobs[0], text: '使用 Python 构建 RAG' }]
    })
  );
});
it('validates questions before accessing the dataset', async () => {
  await expect(
    handler(
      { method: 'POST', body: { datasetId, question: 'x' } } as any,
      new EventEmitter() as any
    )
  ).rejects.toThrow();
  expect(authJobLibrary).not.toHaveBeenCalled();
});
