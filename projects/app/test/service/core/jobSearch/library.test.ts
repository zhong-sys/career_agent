import { beforeEach, expect, it, vi } from 'vitest';
import {
  JobLibraryService,
  formatJobLibraryDocument
} from '@fastgpt/service/core/jobSearch/library/service';
import { answerJobLibrary } from '@fastgpt/service/core/jobSearch/library/answer';
import { jobKnowledgeCache } from '@fastgpt/dal/redis/caches/jobKnowledge';
import { completeJobRag } from '@fastgpt/service/core/jobSearch/rag/completion';
import type { JobLibraryRepository } from '@fastgpt/dal/db/repos/jobLibrary/repo.type';
import { jobRagEvaluationJobs } from '../../../../../../packages/service/test/core/jobSearch/rag/fixtures';

vi.mock('@fastgpt/dal/redis/caches/jobKnowledge', () => ({ jobKnowledgeCache: { get: vi.fn() } }));
vi.mock('@fastgpt/service/core/jobSearch/rag/completion', () => ({ completeJobRag: vi.fn() }));
const actor = { teamId: '507f1f77bcf86cd799439001', tmbId: '507f1f77bcf86cd799439002' };
const datasetId = '507f1f77bcf86cd799439003';
const collectionId = '507f1f77bcf86cd799439004';
const jobs = jobRagEvaluationJobs.slice(0, 2);
const input = {
  datasetId,
  knowledgeId: 'f509b950-9175-4fd6-b5ea-b99cc92675f1',
  jobIds: jobs.map((job) => job.id)
};
let repo: JobLibraryRepository;
let createDocument = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  repo = {
    list: vi.fn(),
    findJobs: vi.fn().mockResolvedValue([]),
    listResumes: vi.fn(),
    getResume: vi.fn()
  };
  createDocument = vi.fn().mockResolvedValue(collectionId);
  vi.mocked(jobKnowledgeCache.get).mockResolvedValue({ jobs } as any);
});
const archive = (signal = new AbortController().signal) =>
  new JobLibraryService(repo).archive({ actor, input, signal, createDocument });

it('archives server facts through native document creation and marks queued, not ready', async () => {
  const result = await archive();
  expect(result.items.map((item) => item.status)).toEqual(['queued', 'queued']);
  expect(jobKnowledgeCache.get).toHaveBeenCalledWith({ actor, id: input.knowledgeId });
  expect(repo.findJobs).toHaveBeenCalledWith({ ...actor, datasetId, jobIds: input.jobIds });
  const document = createDocument.mock.calls[0][0];
  expect(document.text).toContain(jobs[0].description);
  expect(document.text).toContain(jobs[0].url);
  expect(document.job.reason).toBe('');
  expect(formatJobLibraryDocument({ ...jobs[0], reason: 'model hallucination' }).hash).toBe(
    document.hash
  );
});
it('validates every selected source ID before creating any document', async () => {
  await expect(
    new JobLibraryService(repo).archive({
      actor,
      input: { ...input, jobIds: [jobs[0].id, 'forged'] },
      signal: new AbortController().signal,
      createDocument
    })
  ).rejects.toThrow('只能归档');
  expect(createDocument).not.toHaveBeenCalled();
});
it('rejects expired snapshots and incomplete details', async () => {
  vi.mocked(jobKnowledgeCache.get).mockResolvedValueOnce(null);
  await expect(archive()).rejects.toThrow('岗位快照不存在或已过期');
  vi.mocked(jobKnowledgeCache.get).mockResolvedValueOnce({
    jobs: [{ ...jobs[0], detailLevel: 'summary' }, jobs[1]]
  } as any);
  await expect(archive()).rejects.toThrow('缺少详情原文');
  expect(createDocument).not.toHaveBeenCalled();
});
it('skips identical sources and preserves user documents when the source changed', async () => {
  vi.mocked(repo.findJobs).mockResolvedValue(
    jobs.map((job, index) => ({
      _id: collectionId,
      metadata: {
        jobAssistant: {
          version: 1,
          job,
          hash: index ? '0'.repeat(64) : formatJobLibraryDocument(job).hash,
          archivedAt: new Date().toISOString()
        }
      }
    }))
  );
  expect((await archive()).items.map((item) => item.status)).toEqual(['duplicate', 'changed']);
  expect(createDocument).not.toHaveBeenCalled();
});
it('preserves successful documents on partial failure and stops between documents on cancellation', async () => {
  createDocument.mockRejectedValueOnce(new Error('internal credentials must not leak'));
  const result = await archive();
  expect(result.items.map((item) => item.status)).toEqual(['failed', 'queued']);
  expect(JSON.stringify(result)).not.toContain('credentials');
  const controller = new AbortController();
  createDocument.mockClear().mockImplementation(async () => {
    controller.abort();
    return collectionId;
  });
  await expect(archive(controller.signal)).rejects.toThrow();
  expect(createDocument).toHaveBeenCalledTimes(1);
});
it('lists persistent documents without reading the temporary Redis snapshot', async () => {
  vi.mocked(repo.list).mockResolvedValue({
    total: 1,
    rows: [
      {
        _id: collectionId,
        metadata: {
          jobAssistant: {
            version: 1,
            job: jobs[0],
            hash: 'a'.repeat(64),
            archivedAt: new Date().toISOString()
          }
        }
      }
    ]
  });
  const result = await new JobLibraryService(repo).list({
    actor,
    input: { datasetId, page: 2, pageSize: 20 }
  });
  expect(repo.list).toHaveBeenCalledWith({ ...actor, datasetId, offset: 20, limit: 20 });
  expect(result.total).toBe(1);
  expect(jobKnowledgeCache.get).not.toHaveBeenCalled();
});
const ask = () =>
  answerJobLibrary({
    datasetId,
    question: '哪些岗位要求 Python？',
    searchMode: 'mixedRecall',
    signal: new AbortController().signal,
    hits: [{ id: collectionId, job: jobs[0], text: jobs[0].description }]
  });
it('uses actual native recalled text and validates model citations', async () => {
  vi.mocked(completeJobRag).mockImplementation(async (options: any) => {
    const evidence = JSON.parse(options.messages[1].content).evidence;
    return {
      supported: true,
      points: [
        {
          text: '岗位要求使用 Python 构建 RAG 检索增强生成。',
          citations: [{ evidenceId: evidence[0].id }]
        }
      ]
    };
  });
  const result = await ask();
  expect(result.status).toBe('answered');
  expect(result.points[0].citations[0].url).toBe(jobs[0].url);
  expect(jobs[0].description).toContain(result.points[0].citations[0].quote);
});
it('rejects invented salary and falls back to literal recalled evidence', async () => {
  vi.mocked(completeJobRag).mockImplementation(async (options: any) => ({
    supported: true,
    points: [
      {
        text: '月薪100万元',
        citations: [{ evidenceId: JSON.parse(options.messages[1].content).evidence[0].id }]
      }
    ]
  }));
  const result = await ask();
  expect(result.status).toBe('extractive');
  expect(JSON.stringify(result)).not.toContain('100万元');
  expect(result.points[0].citations[0].quote).toBe(jobs[0].description);
});
it('does not call the model without native recall evidence', async () => {
  const result = await answerJobLibrary({
    datasetId,
    question: '岗位',
    searchMode: 'mixedRecall',
    signal: new AbortController().signal,
    hits: []
  });
  expect(result.status).toBe('insufficient_evidence');
  expect(completeJobRag).not.toHaveBeenCalled();
});
it('reports insufficient evidence when recalled jobs cannot support the question', async () => {
  vi.mocked(completeJobRag).mockResolvedValue({ supported: false, points: [] });
  const result = await ask();
  expect(result.status).toBe('insufficient_evidence');
  expect(result.points).toEqual([]);
  expect(result.answer).not.toContain(jobs[0].description);
});
