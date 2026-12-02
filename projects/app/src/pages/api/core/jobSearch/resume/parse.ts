import { NextAPI } from '@/service/middleware/entry';
import type { ApiRequestProps } from '@fastgpt/next/type';
import { authCert } from '@fastgpt/service/support/permission/auth/common';
import { parseApiInput } from '@fastgpt/service/common/zod/requestParseError';
import { ResumeParseSchema } from '@fastgpt/global/core/jobSearch/resume/type';
import { previewResume } from '@fastgpt/service/core/jobSearch/resume/service';
import { readRawContentFromBuffer } from '@fastgpt/service/worker/function';
import { LeaseCache } from '@fastgpt/dal/redis/caches/lease';
import { UserError } from '@fastgpt/global/common/error/utils';

/** POST 本地解析预览；文件不写 S3、不使用外部解析服务。 */
async function handler(req: ApiRequestProps) {
  const actor = await authCert({ req, authToken: true });
  if (req.method !== 'POST') throw new UserError('仅支持 POST');
  const { body } = parseApiInput({ req, bodySchema: ResumeParseSchema });
  return new LeaseCache().withConcurrency({
    key: `job-resume:parse:${actor.teamId}:${actor.tmbId}`,
    label: 'resume-parse',
    concurrency: 1,
    ttlMs: 30000,
    renewIntervalMs: 10000,
    waitTimeoutMs: 1000,
    signal: AbortSignal.timeout(90000),
    fn: (context) =>
      previewResume({ input: body, signal: context.signal, parseFile: readRawContentFromBuffer })
  });
}
export const config = { api: { bodyParser: { sizeLimit: '3mb' } } };
export default NextAPI(handler);
