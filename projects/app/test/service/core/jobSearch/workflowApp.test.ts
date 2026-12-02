import { expect, it, vi } from 'vitest';
import { onCreateApp } from '@/pages/api/core/app/create';
import debugHandler from '@/pages/api/core/workflow/debug';
import { createJobKnowledgeWorkflow } from '@fastgpt/global/core/jobSearch/rag/workflow';
import { AppTypeEnum } from '@fastgpt/global/core/app/constants';
import { storeNodes2RuntimeNodes } from '@fastgpt/global/common/workflow/runtime';
import { MongoAppVersion } from '@fastgpt/service/core/app/version/schema';
import { jobKnowledgeCache, type JobKnowledgeEntry } from '@fastgpt/dal/redis/caches/jobKnowledge';
import { completeJobRag } from '@fastgpt/service/core/jobSearch/rag/completion';
import { embedJobTexts } from '@fastgpt/service/core/jobSearch/rag/embedding';
import { chunkJobDocuments } from '@fastgpt/service/core/jobSearch/rag/retrieval';
import { jobRagEvaluationJobs } from '../../../../../../packages/service/test/core/jobSearch/rag/fixtures';
import { getFakeUsers } from '@test/datas/users';
import { Call } from '@test/utils/request';

vi.mock('@fastgpt/service/core/jobSearch/rag/completion', () => ({ completeJobRag: vi.fn() }));
vi.mock('@fastgpt/service/core/jobSearch/rag/embedding', () => ({ embedJobTexts: vi.fn() }));
vi.mock('@fastgpt/service/core/jobSearch/modelLease', () => ({
  withJobModelLease: ({ fn, signal }: any) => fn(signal)
}));
vi.mock('@fastgpt/dal/redis/caches/jobKnowledge', () => ({
  jobKnowledgeCache: { get: vi.fn(), update: vi.fn() }
}));

it('persists a native workflow app and executes all five nodes through the authenticated step-debug API', async () => {
  const [user] = (await getFakeUsers(1)).members;
  const id = 'f509b950-9175-4fd6-b5ea-b99cc92675f1';
  const actor = { teamId: user.teamId, tmbId: user.tmbId };
  const entry: JobKnowledgeEntry = {
    version: 1,
    id,
    actor,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
    conditions: { city: '苏州', keyword: 'agent' },
    ...chunkJobDocuments(jobRagEvaluationJobs.slice(0, 2)),
    turns: []
  };
  vi.mocked(jobKnowledgeCache.get).mockImplementation(async ({ actor: owner }) =>
    owner.teamId === actor.teamId && owner.tmbId === actor.tmbId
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
        { text: '该岗位提供相关技能要求', citations: [{ evidenceId: input.evidence[0].id }] }
      ]
    };
  });
  const graph = createJobKnowledgeWorkflow(id);
  const appId = await onCreateApp({
    name: 'job-workflow-test',
    type: AppTypeEnum.workflow,
    ...actor,
    ...graph,
    chatConfig: {}
  });
  const stored = await MongoAppVersion.findOne({ appId }).lean();
  expect(stored?.nodes.map((node) => node.nodeId)).toEqual(graph.nodes.map((node) => node.nodeId));
  expect(stored?.edges).toHaveLength(4);
  let nodes = storeNodes2RuntimeNodes(stored!.nodes, ['job-start']);
  let edges = stored!.edges.map((edge) => ({ ...edge, status: 'waiting' as const }));
  let usageId: string | undefined;
  const executed: string[] = [];
  for (let step = 0; step < 5; step++) {
    const response = await Call(debugHandler, {
      auth: user,
      headers: {},
      body: {
        appId,
        nodes,
        edges,
        usageId,
        query: [{ type: 'text', text: { content: '哪些岗位要求Python？' } }],
        chatConfig: {},
        history: []
      }
    });
    expect(
      response.code,
      JSON.stringify({ step, error: String(response.error), stack: response.error?.stack })
    ).toBe(200);
    const data = response.data as any;
    for (const [id, row] of Object.entries(data.nodeResponses) as [string, any][]) {
      if (row.type === 'run') {
        expect(row.response?.errorText).toBeFalsy();
        if (!executed.includes(id)) executed.push(id);
      }
    }
    usageId = data.usageId;
    nodes = data.memoryNodes.map((node: any) => ({
      ...node,
      isEntry: data.entryNodeIds.includes(node.nodeId)
    }));
    edges = data.memoryEdges;
  }
  expect(executed).toEqual(['job-start', 'job-plan', 'job-retrieve', 'job-answer', 'job-reply']);
  expect(
    nodes
      .find((node) => node.nodeId === 'job-answer')
      ?.outputs.find((output) => output.key === 'result')?.value.status
  ).toBe('answered');
  expect(entry.turns).toHaveLength(1);
});
