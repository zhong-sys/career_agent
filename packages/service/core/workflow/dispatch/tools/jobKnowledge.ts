import { getWorkflowContext } from '../context';
import type { DispatchNodeResultType, ModuleDispatchProps } from '../../types/runtime';
import { DispatchNodeResponseKeyEnum } from '@fastgpt/global/core/workflow/runtime/constants';
import {
  executeJobWorkflowStage,
  JobWorkflowParamsSchema
} from '../../../jobSearch/rag/workflowStage';
import { withJobModelLease } from '../../../jobSearch/modelLease';
import { UserError } from '@fastgpt/global/common/error/utils';
import { getJobWorkflowActor } from '../../../jobSearch/rag/executionContext';

/** 原生队列调用的岗位节点；停止信号在等待额度和本地推理期间均传播。 */
export async function dispatchJobKnowledge(
  props: Record<string, unknown>
): Promise<DispatchNodeResultType<Record<string, unknown>>> {
  const { params, runningUserInfo, uid } = props as ModuleDispatchProps<unknown>;
  // 分享入口可能以应用所有者身份运行；私有岗位快照不得因此暴露给外链访客。
  const actor = getJobWorkflowActor();
  if (
    !actor ||
    actor.teamId !== runningUserInfo.teamId ||
    actor.tmbId !== runningUserInfo.tmbId ||
    uid !== actor.tmbId
  )
    throw new UserError('岗位知识节点仅支持已登录成员本人运行，不支持匿名分享入口');
  const context = getWorkflowContext();
  const controller = new AbortController();
  const checkStop = () => {
    if (context.checkIsStopping()) controller.abort();
  };
  checkStop();
  const timer = setInterval(checkStop, 200);
  try {
    const parsed = JobWorkflowParamsSchema.parse(params);
    const output = await withJobModelLease({
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(150000)]),
      fn: (signal) =>
        executeJobWorkflowStage({
          actor: { teamId: runningUserInfo.teamId, tmbId: runningUserInfo.tmbId },
          params: parsed,
          signal
        })
    });
    return {
      data: output,
      [DispatchNodeResponseKeyEnum.nodeResponse]: {
        textOutput: output.result?.answer ?? `${parsed.stage}: ${output.status}`
      }
    };
  } finally {
    clearInterval(timer);
  }
}
