import { randomBytes } from 'node:crypto';
import type { JobKnowledgeActor } from '@fastgpt/dal/redis/caches/jobKnowledge';
import type { StoreNodeItemType } from '@fastgpt/global/core/workflow/type/node';
import type { StoreEdgeItemType } from '@fastgpt/global/core/workflow/type/edge';
import { storeNodes2RuntimeNodes } from '@fastgpt/global/common/workflow/runtime';
import { ChatSourceTypeEnum } from '@fastgpt/global/core/chat/constants';
import { runWorkflow } from '../../workflow/dispatch';
import { runWithContext } from '../../workflow/dispatch/context';
import { prepareWorkflowFileContext } from '../../workflow/dispatch/context/file';
import { createWorkflowEntryNodeResponseSink } from '../../workflow/dispatch/context/nodeResponse';
import { createWorkflowResourceContext } from '../../workflow/dispatch/context/resource';
import { WorkflowVariableState } from '../../workflow/dispatch/context/variables';
import { WorkflowMemoryContext } from '../../workflow/dispatch/context/memory';
import { runWithJobWorkflowActor } from './executionContext';

/** Run a private job graph through the native engine without persisting node responses. */
export async function runPrivateJobWorkflow({
  actor,
  graph,
  question,
  signal,
  outputNodeId = 'job-answer'
}: {
  actor: JobKnowledgeActor;
  graph: { nodes: StoreNodeItemType[]; edges: StoreEdgeItemType[] };
  question: string;
  signal: AbortSignal;
  outputNodeId?: string;
}) {
  signal.throwIfAborted();
  const runId = randomBytes(12).toString('hex');
  const runningAppInfo = {
    sourceType: ChatSourceTypeEnum.app,
    sourceId: runId,
    name: '岗位 RAG 临时工作流',
    teamId: actor.teamId,
    tmbId: actor.tmbId
  };
  const query = [{ type: 'text' as const, text: { content: question } }];
  const { fileContext } = await prepareWorkflowFileContext({
    query,
    histories: [],
    scope: { sourceType: ChatSourceTypeEnum.app, sourceId: runId, uid: actor.tmbId, chatId: runId },
    maxFileAmount: 0,
    maxBytesPerFile: 0
  });
  const variableContext = await WorkflowVariableState.create({
    runningAppInfo,
    uid: actor.tmbId,
    chatId: runId,
    responseChatItemId: runId,
    timezone: 'Asia/Shanghai'
  });
  const nodeResponseSink = createWorkflowEntryNodeResponseSink({
    teamId: actor.teamId,
    sourceType: ChatSourceTypeEnum.app,
    sourceId: runId,
    chatId: runId,
    chatItemDataId: runId,
    nodeResponseWriteConfig: { persistToDb: false, retainInMemory: true }
  });
  const runtimeNodes = storeNodes2RuntimeNodes(graph.nodes, ['job-start']);
  const resourceContext = createWorkflowResourceContext({
    resources: [],
    teamId: actor.teamId,
    isRoot: false
  });
  try {
    const execution = await runWithContext(
      {
        runtimeControl: {
          mode: 'test',
          maxRunTimes: 10,
          workflowDispatchDeep: 0,
          isToolCall: false
        },
        checkIsStopping: () => signal.aborted,
        mcpClientMemory: {},
        fileContext,
        variableContext,
        memoryContext: WorkflowMemoryContext.fromRecord(),
        nodeResponseSink,
        resourceContext
      },
      () =>
        runWithJobWorkflowActor({
          actor,
          fn: () =>
            runWorkflow({
              runningAppInfo,
              runningUserInfo: {
                ...actor,
                teamName: '',
                memberName: '',
                contact: '',
                username: ''
              },
              uid: actor.tmbId,
              chatId: runId,
              responseChatItemId: runId,
              histories: [],
              query,
              stream: false,
              runtimeNodes,
              runtimeEdges: graph.edges.map((edge) => ({ ...edge, status: 'waiting' as const })),
              timezone: 'Asia/Shanghai',
              externalProvider: {},
              lang: 'zh-CN',
              chatConfig: {}
            })
        })
    );
    signal.throwIfAborted();
    const rows = nodeResponseSink.getFlatNodeResponses();
    const workflow = {
      engine: 'fastgpt' as const,
      runId,
      nodes: graph.nodes.map((node) => {
        const row = rows.find((row) => row.nodeId === node.nodeId);
        return {
          nodeId: node.nodeId,
          name: node.name,
          status: row
            ? row.errorText
              ? ('failed' as const)
              : ('success' as const)
            : ('skipped' as const),
          durationMs: (row?.runningTime ?? 0) * 1000
        };
      })
    };
    const error =
      execution.workflowRuntimeSummary.errorCount || execution.workflowRuntimeSummary.errorText;
    if (error)
      return {
        error: (
          rows.find((row) => row.errorText)?.errorText ||
          execution.workflowRuntimeSummary.errorText ||
          'Workflow failed'
        )
          .replace(/(?:https?|rediss?):\/\/\S+/g, '[endpoint]')
          .slice(0, 250),
        workflow,
        result: undefined
      };
    const result = runtimeNodes
      .find((node) => node.nodeId === outputNodeId)
      ?.outputs.find((output) => output.key === 'result')?.value;
    return { result, workflow, error: undefined };
  } finally {
    await nodeResponseSink.close();
  }
}
