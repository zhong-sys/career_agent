import { beforeEach, expect, it, vi } from 'vitest';
import { runResumeMatchWorkflow } from '@fastgpt/service/core/jobSearch/resume/workflow';
import { dispatchJobResumeMatch } from '@fastgpt/service/core/workflow/dispatch/tools/jobResumeMatch';
import {
  createResumeMatchContext,
  executeResumeMatchStage,
  withResumeMatchContext
} from '@fastgpt/service/core/jobSearch/resume/match';
import { completeJobRag } from '@fastgpt/service/core/jobSearch/rag/completion';
vi.mock('@fastgpt/service/core/jobSearch/rag/completion', () => ({ completeJobRag: vi.fn() }));
vi.mock('@fastgpt/service/core/jobSearch/modelLease', () => ({
  withJobModelLease: ({ fn, signal }: any) => fn(signal)
}));
const actor = {
  teamId: '654a4107c32f3bf5f998452f',
  tmbId: '65ab7007462ada7dbb899948',
  isRoot: false
};
const input = {
  resumeDatasetId: '507f1f77bcf86cd799439001',
  resumeCollectionId: '507f1f77bcf86cd799439002',
  jobDatasetId: '507f1f77bcf86cd799439003',
  jobCollectionId: '507f1f77bcf86cd799439004'
};
const loadDocuments = vi.fn();
const recall = vi.fn();
const options = () => ({
  actor,
  input,
  deps: { loadDocuments, recall },
  signal: new AbortController().signal
});
beforeEach(() => {
  vi.resetAllMocks();
  loadDocuments.mockResolvedValue({ jobTitle: 'RAG工程师', jobHash: 'a', resumeHash: 'b' });
  recall.mockImplementation(async (kind) => [
    {
      id: `${kind}-chunk`,
      text:
        kind === 'job'
          ? '岗位要求使用 Python 构建 RAG 系统。'
          : '合成简历项目：使用 Python 开发 RAG，完成分块、向量检索与原文引用。'
    }
  ]);
  vi.mocked(completeJobRag).mockImplementation(async (options: any) =>
    Object.fromEntries(
      JSON.parse(options.messages[1].content)
        .evidence.filter((unit: any) => unit.kind === 'job')
        .map((unit: any) => [unit.id, { status: 'supported', resumeEvidenceIds: ['R1'] }])
    )
  );
});
it('executes all five native nodes and returns evidence with real node status and duration', async () => {
  const result = await runResumeMatchWorkflow(options());
  expect(result.status).toBe('completed');
  expect(result.workflow?.nodes).toHaveLength(5);
  expect(result.workflow?.nodes.every((node) => node.status === 'success')).toBe(true);
  expect(result.items[0].resumeEvidence[0].text).toContain('合成简历项目');
  expect(recall.mock.calls.map((args) => args[0])).toEqual(['job', 'resume']);
  expect(loadDocuments).toHaveBeenCalledTimes(3);
});
it('does not call a model when either selected document lacks indexed evidence', async () => {
  recall.mockResolvedValue([]);
  const result = await runResumeMatchWorkflow(options());
  expect(result.status).toBe('insufficient_evidence');
  expect(completeJobRag).not.toHaveBeenCalled();
});
it('requires exactly one keyed model judgment per requirement and assesses the full denominator', async () => {
  recall.mockImplementation(async (kind) => [
    {
      id: kind,
      text:
        kind === 'job'
          ? '岗位要求使用 Python 构建 RAG 系统。熟悉 LangChain 框架的研发实践。'
          : '合成项目：使用 Python 开发 RAG 检索系统。'
    }
  ]);
  const result = await runResumeMatchWorkflow(options());
  expect(result.assessment?.criteria).toHaveLength(2);
  expect(result.assessment?.evaluated).toBe(2);
  const schema = vi.mocked(completeJobRag).mock.calls[0][0].schema;
  expect(schema.safeParse({ J1: { status: 'supported', resumeEvidenceIds: ['R1'] } }).success).toBe(
    false
  );
  expect(
    schema.safeParse({
      J1: { status: 'supported', resumeEvidenceIds: [] },
      J2: { status: 'not_found', resumeEvidenceIds: [] }
    }).success
  ).toBe(false);
});
it('reports a failed native stage when selected documents were deleted or changed', async () => {
  loadDocuments
    .mockResolvedValueOnce({ jobTitle: 'RAG工程师', jobHash: 'a', resumeHash: 'b' })
    .mockRejectedValue(new Error('资料不存在'));
  const result = await runResumeMatchWorkflow(options());
  expect(result.status).toBe('failed');
  expect(result.summary).toContain('资料不存在');
  expect(result.workflow?.nodes.some((node) => node.status === 'failed')).toBe(true);
  expect(completeJobRag).not.toHaveBeenCalled();
});
it('cannot be run through a forged owner or anonymous native node invocation', async () => {
  await expect(
    dispatchJobResumeMatch({
      params: { stage: 'retrieve' },
      runningUserInfo: actor,
      uid: actor.tmbId
    })
  ).rejects.toThrow('不支持匿名');
  const context = createResumeMatchContext(options());
  await expect(
    withResumeMatchContext({
      context,
      fn: () => executeResumeMatchStage({ stage: 'retrieve', actor: { ...actor, tmbId: 'other' } })
    })
  ).rejects.toThrow('仅能由本人');
});
it('stops before another stage after cancellation and does not put drafts in node output', async () => {
  const controller = new AbortController();
  const context = createResumeMatchContext({ ...options(), signal: controller.signal });
  await withResumeMatchContext({
    context,
    fn: async () => {
      const output = await executeResumeMatchStage({ stage: 'retrieve', actor });
      expect(output).toEqual({ status: 'running', answer: '' });
      expect(JSON.stringify(output)).not.toContain('合成简历');
      controller.abort();
      await expect(executeResumeMatchStage({ stage: 'analyze', actor })).rejects.toThrow();
    }
  });
  expect(completeJobRag).not.toHaveBeenCalled();
});
