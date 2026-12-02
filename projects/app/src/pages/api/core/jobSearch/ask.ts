import type { ApiRequestProps, ApiResponseType } from '@fastgpt/next/type';
import { authCert } from '@fastgpt/service/support/permission/auth/common';
import { parseApiInput } from '@fastgpt/service/common/zod/requestParseError';
import { UserError } from '@fastgpt/global/common/error/utils';
import {
  AskJobKnowledgeBodySchema,
  AskJobKnowledgeResponseSchema,
  type AskJobKnowledgeBody,
  type AskJobKnowledgeResponse
} from '@fastgpt/global/openapi/core/jobSearch/rag';
import { NextAPI } from '@/service/middleware/entry';
import { runJobKnowledgeWorkflow } from '@fastgpt/service/core/jobSearch/rag/workflow';

/** 身份来自原有登录鉴权；不信任客户端提供的团队、岗位正文或模型工具代码。 */
async function handler(
  req: ApiRequestProps<AskJobKnowledgeBody>,
  res: ApiResponseType
): Promise<AskJobKnowledgeResponse> {
  const { teamId, tmbId } = await authCert({ req, authToken: true });
  if (req.method !== 'POST') throw new UserError('仅支持 POST 请求');
  const { body } = parseApiInput({ req, bodySchema: AskJobKnowledgeBodySchema });
  const controller = new AbortController();
  const disconnect = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.once('close', disconnect);
  try {
    return AskJobKnowledgeResponseSchema.parse(
      await runJobKnowledgeWorkflow({
        actor: { teamId, tmbId },
        input: body,
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(160000)])
      })
    );
  } finally {
    res.off('close', disconnect);
  }
}
export default NextAPI(handler);
