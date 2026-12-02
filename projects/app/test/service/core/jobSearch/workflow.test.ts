import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runJobKnowledgeWorkflow } from '@fastgpt/service/core/jobSearch/rag/workflow';
import { executeJobWorkflowStage } from '@fastgpt/service/core/jobSearch/rag/workflowStage';
import { dispatchJobKnowledge } from '@fastgpt/service/core/workflow/dispatch/tools/jobKnowledge';
import { completeJobRag } from '@fastgpt/service/core/jobSearch/rag/completion';
import { embedJobTexts } from '@fastgpt/service/core/jobSearch/rag/embedding';
import { jobKnowledgeCache, type JobKnowledgeEntry } from '@fastgpt/dal/redis/caches/jobKnowledge';
import { chunkJobDocuments } from '@fastgpt/service/core/jobSearch/rag/retrieval';
import { jobRagEvaluationJobs } from '../../../../../../packages/service/test/core/jobSearch/rag/fixtures';

vi.mock('@fastgpt/service/core/jobSearch/rag/completion', () => ({ completeJobRag: vi.fn() }));
vi.mock('@fastgpt/service/core/jobSearch/rag/embedding', () => ({ embedJobTexts: vi.fn() }));
vi.mock('@fastgpt/service/core/jobSearch/modelLease', () => ({
  withJobModelLease: ({ fn, signal }: any) => fn(signal)
}));
vi.mock('@fastgpt/dal/redis/caches/jobKnowledge', () => ({
  jobKnowledgeCache: { get: vi.fn(), update: vi.fn() }
}));
const actor = { teamId: '654a4107c32f3bf5f998452f', tmbId: '65ab7007462ada7dbb899948' };
const id = 'f509b950-9175-4fd6-b5ea-b99cc92675f1';
let entry: JobKnowledgeEntry;
beforeEach(() => {
  vi.clearAllMocks();
  entry = {
    version: 1,
    id,
    actor,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    conditions: { city: '苏州', keyword: 'agent' },
    ...chunkJobDocuments(jobRagEvaluationJobs.slice(0, 3)),
    turns: []
  };
  vi.mocked(jobKnowledgeCache.get).mockImplementation(async ({ actor: owner, id: requested }) =>
    owner.teamId === actor.teamId && owner.tmbId === actor.tmbId && requested === id
      ? structuredClone(entry)
      : undefined
  );
  vi.mocked(jobKnowledgeCache.update).mockImplementation(async ({ state }) => {
    Object.assign(entry, state);
    return structuredClone(entry);
  });
  vi.mocked(embedJobTexts).mockImplementation(async ({ texts }) => texts.map(() => [1, 1]));
  vi.mocked(completeJobRag).mockImplementation(async (options: any) => {
    const input = JSON.parse(options.messages[1].content);
    if (options.name === 'job_agent_plan')
      return { tool: 'hybrid_search', query: 'Python RAG', jobIds: [] };
    if (options.name === 'job_rag_rerank')
      return {
        ids: input.chunks.slice(0, Math.min(4, input.chunks.length)).map((chunk: any) => chunk.id)
      };
    return {
      supported: true,
      points: [
        { text: '该岗位提供了相关技能要求', citations: [{ evidenceId: input.evidence[0].id }] }
      ]
    };
  });
});
const signal = () => new AbortController().signal;
const plan = () =>
  executeJobWorkflowStage({
    actor,
    params: { stage: 'plan', knowledgeId: id, question: '哪些岗位要求 Python？' },
    signal: signal()
  });
describe('native job knowledge workflow', () => {
  it('runs the native queue through start, three real stage dispatchers and reply', async () => {
    const result = await runJobKnowledgeWorkflow({
      actor,
      input: { knowledgeId: id, question: '哪些岗位要求 Python？' },
      signal: signal()
    });
    expect(result.status).toBe('answered');
    expect(result.workflow?.engine).toBe('fastgpt');
    expect(result.workflow?.nodes.map((node) => node.nodeId)).toEqual([
      'job-start',
      'job-plan',
      'job-retrieve',
      'job-answer',
      'job-reply'
    ]);
    expect(result.workflow?.nodes.every((node) => node.status === 'success')).toBe(true);
    expect(result.points[0].citations[0].url).toBeTruthy();
    expect(entry.turns).toHaveLength(1);
  });
  it('binds signed stage state to its owner and order, rejecting changes and expiry', async () => {
    const planned = await plan();
    expect(planned.state).not.toContain('vectors');
    const run = (state: string, owner = actor, stage: 'retrieve' | 'answer' = 'retrieve') =>
      executeJobWorkflowStage({ actor: owner, params: { stage, state }, signal: signal() });
    await expect(run(`${planned.state}x`)).rejects.toThrow('阶段凭据无效');
    await expect(run(planned.state, { ...actor, tmbId: 'other-member' })).rejects.toThrow(
      '阶段凭据无效'
    );
    await expect(run(planned.state, actor, 'answer')).rejects.toThrow('阶段凭据无效');
    const originalNow = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(originalNow + 6 * 60000);
    try {
      await expect(run(planned.state)).rejects.toThrow('阶段凭据无效');
    } finally {
      clock.mockRestore();
    }
    const recalled = await run(planned.state);
    expect(recalled.state).not.toBe(planned.state);
    expect((await run(recalled.state, actor, 'answer')).result?.status).toBe('answered');
  });
  it('rejects anonymous share execution before acquiring model capacity or reading snapshots', async () => {
    await expect(
      dispatchJobKnowledge({
        uid: 'anonymous-visitor',
        runningUserInfo: actor,
        params: { stage: 'plan', knowledgeId: id, question: 'Python岗位' }
      })
    ).rejects.toThrow('不支持匿名分享');
    expect(jobKnowledgeCache.get).not.toHaveBeenCalled();
    await expect(
      dispatchJobKnowledge({
        uid: actor.tmbId,
        runningUserInfo: actor,
        params: { stage: 'plan', knowledgeId: id, question: 'Python岗位' }
      })
    ).rejects.toThrow('不支持匿名分享');
    expect(jobKnowledgeCache.get).not.toHaveBeenCalled();
  });
  it('stops an already cancelled run before any node or model execution', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      runJobKnowledgeWorkflow({
        actor,
        input: { knowledgeId: id, question: 'Python岗位' },
        signal: controller.signal
      })
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(completeJobRag).not.toHaveBeenCalled();
  });
});
