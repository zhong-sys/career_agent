import type { DispatchNodeResultType, ModuleDispatchProps } from '../../types/runtime';
import { z } from 'zod';
import { getJobWorkflowActor } from '../../../jobSearch/rag/executionContext';
import { executeResumeMatchStage } from '../../../jobSearch/resume/match';
import { UserError } from '@fastgpt/global/common/error/utils';
import { DispatchNodeResponseKeyEnum } from '@fastgpt/global/core/workflow/runtime/constants';

/** 原生阶段节点只接收阶段名，身份与证据由已鉴权入口注入。 */
export async function dispatchJobResumeMatch(
  props: Record<string, unknown>
): Promise<DispatchNodeResultType<Record<string, unknown>>> {
  const { params, runningUserInfo, uid } = props as ModuleDispatchProps<unknown>;
  const actor = getJobWorkflowActor();
  if (
    !actor ||
    actor.teamId !== runningUserInfo.teamId ||
    actor.tmbId !== runningUserInfo.tmbId ||
    uid !== actor.tmbId
  )
    throw new UserError('简历匹配不支持匿名分享入口');
  const stage = z
    .enum(['retrieve', 'analyze', 'validate'])
    .parse((params as { stage?: unknown }).stage);
  const data = await executeResumeMatchStage({ stage, actor });
  return {
    data,
    [DispatchNodeResponseKeyEnum.nodeResponse]: { textOutput: `${stage}: ${data.status}` }
  };
}
