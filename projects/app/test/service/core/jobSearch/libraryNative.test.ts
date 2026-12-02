import { expect, it, vi } from 'vitest';
import createDataset from '@/pages/api/core/dataset/create';
import importJobs from '@/pages/api/core/jobSearch/library/import';
import listJobs from '@/pages/api/core/jobSearch/library/list';
import { Call } from '@test/utils/request';
import { getRootUser } from '@test/datas/users';
import { jobKnowledgeCache } from '@fastgpt/dal/redis/caches/jobKnowledge';
import { MongoDatasetCollection } from '@fastgpt/service/core/dataset/collection/schema';
import { MongoDatasetTraining } from '@fastgpt/service/core/dataset/training/schema';
import { injectRepo } from '@fastgpt/dal/db/container';
import { JobLibraryRepoToken } from '@fastgpt/dal/db/repos/jobLibrary/repo';
import { jobRagEvaluationJobs } from '../../../../../../packages/service/test/core/jobSearch/rag/fixtures';

vi.mock('@fastgpt/dal/redis/caches/jobKnowledge', () => ({ jobKnowledgeCache: { get: vi.fn() } }));
vi.mock('@fastgpt/dal/redis/caches/lease', () => ({
  LeaseCache: class {
    withConcurrency({ fn, signal }: any) {
      return fn({
        signal,
        assertValid() {
          signal?.throwIfAborted();
        }
      });
    }
  }
}));

it('creates native chunks and training tasks, persists archives without Redis and isolates owners/datasets', async () => {
  const owner = await getRootUser();
  const foreign = await getRootUser();
  const created = await Call(createDataset, {
    auth: owner,
    method: 'POST',
    body: { name: 'job-library-native-test', intro: '', type: 'dataset' }
  });
  expect(created.code, String(created.error)).toBe(200);
  const datasetId = created.data;
  const job = jobRagEvaluationJobs[0];
  vi.mocked(jobKnowledgeCache.get).mockResolvedValue({ jobs: [job] } as any);
  const body = { datasetId, knowledgeId: 'f509b950-9175-4fd6-b5ea-b99cc92675f1', jobIds: [job.id] };
  const imported = await Call(importJobs, { auth: owner, method: 'POST', body });
  expect(imported.code, String(imported.error)).toBe(200);
  expect(imported.data.items[0].status).toBe('queued');
  const collectionId = imported.data.items[0].collectionId;
  expect(
    await MongoDatasetCollection.countDocuments({
      _id: collectionId,
      datasetId,
      teamId: owner.teamId
    })
  ).toBe(1);
  expect(await MongoDatasetTraining.countDocuments({ collectionId, datasetId })).toBeGreaterThan(0);
  const duplicate = await Call(importJobs, { auth: owner, method: 'POST', body });
  expect(duplicate.data.items[0].status).toBe('duplicate');
  expect(await MongoDatasetCollection.countDocuments({ datasetId })).toBe(1);
  vi.mocked(jobKnowledgeCache.get).mockResolvedValue(null);
  const listed = await Call(listJobs, { auth: owner, method: 'POST', body: { datasetId } });
  expect(listed.code, String(listed.error)).toBe(200);
  expect(listed.data.items[0].job.id).toBe(job.id);
  const denied = await Call(listJobs, { auth: foreign, method: 'POST', body: { datasetId } });
  expect(denied.code).toBe(500);
  const repo = injectRepo(JobLibraryRepoToken);
  expect(
    (
      await repo.list({
        teamId: foreign.teamId,
        tmbId: foreign.tmbId,
        datasetId,
        offset: 0,
        limit: 20
      })
    ).total
  ).toBe(0);
  expect(
    await repo.findJobs({ teamId: owner.teamId, tmbId: foreign.tmbId, datasetId, jobIds: [job.id] })
  ).toEqual([]);
  expect(
    await repo.findJobs({
      teamId: owner.teamId,
      tmbId: owner.tmbId,
      datasetId: foreign.teamId,
      collectionIds: [collectionId]
    })
  ).toEqual([]);
});
