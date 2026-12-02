import { beforeEach, describe, expect, it, vi } from 'vitest';
import { askJobKnowledge } from '@fastgpt/service/core/jobSearch/rag/pipeline';
import { completeJobRag } from '@fastgpt/service/core/jobSearch/rag/completion';
import { embedJobTexts } from '@fastgpt/service/core/jobSearch/rag/embedding';
import { jobKnowledgeCache, type JobKnowledgeEntry } from '@fastgpt/dal/redis/caches/jobKnowledge';
import { chunkJobDocuments } from '@fastgpt/service/core/jobSearch/rag/retrieval';
import { jobRagEvaluationJobs } from '../../../../../../packages/service/test/core/jobSearch/rag/fixtures';
vi.mock('@fastgpt/service/env', async (importOriginal) => ({
  ...(await importOriginal()),
  serviceEnv: { JOB_SEARCH_EMBEDDING_MODEL: 'test-embed', JOB_SEARCH_EMBEDDING_PREFIX: 'nomic' }
}));
vi.mock('@fastgpt/service/core/jobSearch/rag/completion', () => ({ completeJobRag: vi.fn() }));
vi.mock('@fastgpt/service/core/jobSearch/rag/embedding', () => ({ embedJobTexts: vi.fn() }));
vi.mock('@fastgpt/dal/redis/caches/jobKnowledge', () => ({
  jobKnowledgeCache: { get: vi.fn(), update: vi.fn() }
}));
const actor = { teamId: 'team-a', tmbId: 'member-a' };
let entry: JobKnowledgeEntry;
let invalidAnswer = false;
let unsupported = false;
let invalidPlan = false;
let partialInvalidAnswer = false;
beforeEach(() => {
  vi.clearAllMocks();
  invalidAnswer = false;
  unsupported = false;
  invalidPlan = false;
  partialInvalidAnswer = false;
  const docs = chunkJobDocuments(jobRagEvaluationJobs.slice(0, 3));
  entry = {
    version: 1,
    id: 'f509b950-9175-4fd6-b5ea-b99cc92675f1',
    actor,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 8 * 3600000).toISOString(),
    conditions: { city: '苏州', keyword: 'agent' },
    ...docs,
    turns: [{ question: '上一次的问题', answer: '上一次的证据结论' }]
  };
  vi.mocked(jobKnowledgeCache.get).mockImplementation(async () => structuredClone(entry));
  vi.mocked(embedJobTexts).mockImplementation(async ({ texts, kind }) =>
    texts.map((_, index) => (kind === 'query' ? [1, 1] : [1, index + 1]))
  );
  vi.mocked(completeJobRag).mockImplementation(async (options: any) => {
    const data = JSON.parse(options.messages[1].content);
    if (options.name === 'job_agent_plan')
      return {
        tool: 'hybrid_search',
        query: 'Python RAG',
        jobIds: invalidPlan ? ['unknown-job'] : []
      };
    if (options.name === 'job_rag_rerank')
      return {
        ids: data.chunks.slice(0, Math.min(4, data.chunks.length)).map((chunk: any) => chunk.id)
      };
    if (unsupported) return { supported: false, points: [] };
    const ids = [...new Set(data.evidence.map((unit: any) => unit.jobId))] as string[];
    return {
      supported: true,
      points: ids.slice(0, 2).map((id, index) => ({
        text:
          invalidAnswer || (partialInvalidAnswer && index === 1)
            ? '虚构月薪100万元'
            : '有原文支持的技能说明',
        citations: [
          {
            evidenceId: invalidAnswer
              ? 'E999'
              : data.evidence.find((unit: any) => unit.jobId === id).id
          }
        ]
      }))
    };
  });
});
describe('controlled job RAG agent', () => {
  it('removes an unsupported point while preserving independently verified conclusions', async () => {
    partialInvalidAnswer = true;
    const result = await ask();
    expect(result.status).toBe('answered');
    expect(result.points).toHaveLength(1);
    expect(result.warnings.join()).toContain('已移除');
    expect(JSON.stringify(result.points)).not.toContain('100万元');
  });
  it('resolves follow-up references from the previous grounded job scope', async () => {
    entry.turns = [
      {
        question: '比较两个岗位',
        answer: '前次回答',
        jobIds: entry.jobs.slice(0, 2).map((job) => job.id)
      }
    ];
    const result = await ask('它们需要哪些技能？');
    expect(result.plan.jobIds).toEqual(entry.jobs.slice(0, 2).map((job) => job.id));
    expect(result.trace.some((step) => step.tool === 'agent.memory_scope')).toBe(true);
  });
  const ask = (question = '哪些岗位要求 Python 和 RAG？') =>
    askJobKnowledge({
      actor,
      input: { knowledgeId: entry.id, question },
      signal: new AbortController().signal
    });
  it('uses real embedding adapter, short memory and verified evidence identifiers', async () => {
    const result = await ask();
    expect(result.status).toBe('answered');
    expect(result.retrieval.mode).toBe('hybrid');
    expect(result.retrieval.reranked).toBe(true);
    expect(result.points[0].citations[0].quote.length).toBeGreaterThan(3);
    expect(
      entry.chunks.some((chunk) => chunk.text.includes(result.points[0].citations[0].quote))
    ).toBe(true);
    const planCall = vi
      .mocked(completeJobRag)
      .mock.calls.find(([options]) => options.name === 'job_agent_plan')![0];
    expect(JSON.parse(planCall.messages[1].content).history[0].question).toBe('上一次的问题');
    expect(jobKnowledgeCache.update).toHaveBeenCalledWith(
      expect.objectContaining({
        actor,
        id: entry.id,
        state: expect.objectContaining({ vectors: expect.any(Array) })
      })
    );
  });
  it('locks explicit comparison to the requested two jobs even when the model plan is invalid', async () => {
    invalidPlan = true;
    const result = await ask('比较前两个岗位的技术要求');
    expect(result.plan.tool).toBe('compare_jobs');
    expect(result.plan.jobIds).toEqual(entry.jobs.slice(0, 2).map((job) => job.id));
    expect(
      new Set(result.points.flatMap((point) => point.citations.map((citation) => citation.jobId)))
    ).toEqual(new Set(entry.jobs.slice(0, 2).map((job) => job.id)));
  });
  it('reuses an already built index instead of regenerating document vectors', async () => {
    entry.vectors = entry.chunks.map((_, index) => [1, index + 1]);
    entry.embeddingModel = 'test-embed/nomic';
    await ask();
    expect(embedJobTexts).toHaveBeenCalledTimes(1);
    expect(vi.mocked(embedJobTexts).mock.calls[0][0].kind).toBe('query');
  });
  it('degrades explicitly to keyword retrieval and never manufactures vectors', async () => {
    vi.mocked(embedJobTexts).mockRejectedValue(new Error('embedding unavailable'));
    const result = await ask();
    expect(result.retrieval.mode).toBe('lexical');
    expect(result.warnings.join()).toContain('关键词检索');
    expect(result.trace.find((step) => step.tool === 'retrieve.cosine')?.status).toBe('skipped');
  });
  it('keeps unsupported questions and unverified generation separate from an answer', async () => {
    unsupported = true;
    expect((await ask()).status).toBe('insufficient_evidence');
    unsupported = false;
    invalidAnswer = true;
    const result = await ask();
    expect(result.status).toBe('extractive');
    expect(JSON.stringify(result.points)).not.toContain('100万元');
  });
  it('fails closed on an unavailable snapshot and does not run an already cancelled task', async () => {
    vi.mocked(jobKnowledgeCache.get).mockResolvedValue(undefined);
    await expect(ask()).rejects.toMatchObject({
      message: expect.stringContaining('不存在或已过期')
    });
    expect(completeJobRag).not.toHaveBeenCalled();
    const controller = new AbortController();
    controller.abort();
    await expect(
      askJobKnowledge({
        actor,
        input: { knowledgeId: entry.id, question: 'Python 岗位' },
        signal: controller.signal
      })
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});
