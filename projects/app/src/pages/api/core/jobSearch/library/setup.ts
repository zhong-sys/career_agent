import { NextAPI } from '@/service/middleware/entry';
import type { ApiRequestProps } from '@fastgpt/next/type';
import { authUserPer } from '@fastgpt/service/support/permission/user/auth';
import { UserError } from '@fastgpt/global/common/error/utils';
import { jobLibraryModels } from '@/service/core/jobSearch/library/models';

/** 无业务入参；GET只读检查，POST仅管理员登记既有本地模型。 */
async function handler(req: ApiRequestProps) {
  if (req.method !== 'GET' && req.method !== 'POST') throw new UserError('仅支持 GET 或 POST');
  const { teamId, tmbId, isRoot } = await authUserPer({ req, authToken: true });
  return jobLibraryModels({
    actor: { teamId, tmbId, isRoot: !!isRoot },
    initialize: req.method === 'POST'
  });
}
export default NextAPI(handler);
