import type { ApiRequestProps, ApiResponseType } from '@fastgpt/next/type';
import { NextAPI } from '@/service/middleware/entry';
import { authCert } from '@fastgpt/service/support/permission/auth/common';
import { parseApiInput } from '@fastgpt/service/common/zod/requestParseError';
import { UserError } from '@fastgpt/global/common/error/utils';
import {
  SearchJobsBodySchema,
  SearchJobsResponseSchema,
  type SearchJobsBody,
  type SearchJobsResponse
} from '@fastgpt/global/openapi/core/jobSearch/api';
import { searchJobs } from '@/service/core/jobSearch/service';
import { attachJobKnowledge } from '@fastgpt/service/core/jobSearch/rag/knowledge';
import { withJobModelLease } from '@fastgpt/service/core/jobSearch/modelLease';

/** 登录用户查询公开岗位；客户端断开或请求超时会取消剩余抓取和模型调用。 */
async function handler(
  req: ApiRequestProps<SearchJobsBody>,
  res: ApiResponseType
): Promise<SearchJobsResponse> {
  const { teamId, tmbId } = await authCert({ req, authToken: true });
  if (req.method !== 'POST') throw new UserError('仅支持 POST 请求');
  const { body } = parseApiInput({ req, bodySchema: SearchJobsBodySchema });
  const controller = new AbortController();
  const disconnect = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.once('close', disconnect);
  try {
    return await withJobModelLease({
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(160000)]),
      fn: async (signal) => {
        const result = SearchJobsResponseSchema.parse(await searchJobs(body, signal));
        signal.throwIfAborted();
        return SearchJobsResponseSchema.parse(
          await attachJobKnowledge({
            actor: { teamId, tmbId },
            result,
            conditions: { city: body.city, keyword: body.keyword }
          })
        );
      }
    });
  } catch (error) {
    if (controller.signal.aborted) throw new UserError('查询已取消');
    if (error instanceof DOMException && error.name === 'TimeoutError')
      throw new UserError('查询超时，请稍后重试');
    throw error;
  } finally {
    res.off('close', disconnect);
  }
}

export default NextAPI(handler);
