import {
  AskJobKnowledgeResultSchema,
  type AskJobKnowledgeInput
} from '@fastgpt/global/core/jobSearch/rag/type';
import type { JobKnowledgeActor } from '@fastgpt/dal/redis/caches/jobKnowledge';
import { createJobKnowledgeWorkflow } from '@fastgpt/global/core/jobSearch/rag/workflow';
import { UserError } from '@fastgpt/global/common/error/utils';
import { runPrivateJobWorkflow } from './workflowExecution';

/** Execute the snapshot workflow with the shared native runner. */
export async function runJobKnowledgeWorkflow({
  actor,
  input,
  signal
}: {
  actor: JobKnowledgeActor;
  input: AskJobKnowledgeInput;
  signal: AbortSignal;
}) {
  const execution = await runPrivateJobWorkflow({
    actor,
    graph: createJobKnowledgeWorkflow(input.knowledgeId),
    question: input.question,
    signal
  });
  if (execution.error) throw new UserError(`岗位工作流执行失败：${execution.error}`);
  return AskJobKnowledgeResultSchema.parse({
    ...AskJobKnowledgeResultSchema.parse(execution.result),
    workflow: execution.workflow
  });
}
