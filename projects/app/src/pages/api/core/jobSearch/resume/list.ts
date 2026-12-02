import { NextAPI } from '@/service/middleware/entry';
import type { ApiRequestProps } from '@fastgpt/next/type';
import { authCert } from '@fastgpt/service/support/permission/auth/common';
import { parseApiInput } from '@fastgpt/service/common/zod/requestParseError';
import { ResumeListSchema } from '@fastgpt/global/core/jobSearch/resume/type';
import { ResumeLibraryService } from '@fastgpt/service/core/jobSearch/resume/service';
import { authResumeLibrary } from '@/service/core/jobSearch/resume/access';
import { UserError } from '@fastgpt/global/common/error/utils';
async function handler(req: ApiRequestProps) {
  const actor = await authCert({ req, authToken: true });
  if (req.method !== 'POST') throw new UserError('仅支持 POST');
  const { body } = parseApiInput({ req, bodySchema: ResumeListSchema });
  await authResumeLibrary({ actor, datasetId: body.datasetId });
  return new ResumeLibraryService().list({ actor, ...body });
}
export default NextAPI(handler);
