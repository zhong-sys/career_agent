import { NextAPI } from '@/service/middleware/entry';
import type { ApiRequestProps } from '@fastgpt/next/type';
import { authCert } from '@fastgpt/service/support/permission/auth/common';
import { parseApiInput } from '@fastgpt/service/common/zod/requestParseError';
import { JobLibraryListSchema } from '@fastgpt/global/core/jobSearch/library/type';
import { JobLibraryService } from '@fastgpt/service/core/jobSearch/library/service';
import { authJobLibrary } from '@/service/core/jobSearch/library/access';
import { UserError } from '@fastgpt/global/common/error/utils';

async function handler(req: ApiRequestProps) {
  const { teamId, tmbId, isRoot } = await authCert({ req, authToken: true });
  if (req.method !== 'POST') throw new UserError('仅支持 POST');
  const { body } = parseApiInput({ req, bodySchema: JobLibraryListSchema });
  const actor = { teamId, tmbId, isRoot: !!isRoot };
  await authJobLibrary({ actor, datasetId: body.datasetId });
  return new JobLibraryService().list({ actor, input: body });
}
export default NextAPI(handler);
