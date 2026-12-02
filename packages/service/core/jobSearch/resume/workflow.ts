import { MatchResultSchema, type MatchInput } from '@fastgpt/global/core/jobSearch/resume/type';
import { createResumeMatchWorkflow } from '@fastgpt/global/core/jobSearch/resume/workflow';
import {
  createResumeMatchContext,
  withResumeMatchContext,
  type MatchActor,
  type MatchDependencies
} from './match';
import { runPrivateJobWorkflow } from '../rag/workflowExecution';

/** 原生图运行后只返回已校验报告与节点耗时，草案/证据不写入节点日志。 */
export async function runResumeMatchWorkflow({
  actor,
  input,
  deps,
  signal
}: {
  actor: MatchActor;
  input: MatchInput;
  deps: MatchDependencies;
  signal: AbortSignal;
}) {
  const context = createResumeMatchContext({ actor, input, deps, signal });
  return withResumeMatchContext({
    context,
    fn: async () => {
      const execution = await runPrivateJobWorkflow({
        actor,
        graph: createResumeMatchWorkflow(),
        question: '分析所选简历与岗位',
        signal
      });
      return MatchResultSchema.parse({
        ...context.result,
        ...(execution.error ? { status: 'failed', summary: `匹配未完成：${execution.error}` } : {}),
        workflow: execution.workflow
      });
    }
  });
}
