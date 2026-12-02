import { NextAPI } from '@/service/middleware/entry';
import type { ApiRequestProps, ApiResponseType } from '@fastgpt/next/type';
import { parseHeaderCert } from '@fastgpt/service/support/permission/auth/common';
import { parseApiInput } from '@fastgpt/service/common/zod/requestParseError';
import {
  JobLibraryAskSchema,
  JobLibraryAnswerSchema
} from '@fastgpt/global/core/jobSearch/library/type';
import { authJobLibrary } from '@/service/core/jobSearch/library/access';
import { UserError } from '@fastgpt/global/common/error/utils';
import { DatasetSearchParamsSchema } from '@fastgpt/global/core/dataset/search/type';
import { searchDatasetForApi } from '@/service/core/dataset/search';
import { injectRepo } from '@fastgpt/dal/db/container';
import { JobLibraryRepoToken } from '@fastgpt/dal/db/repos/jobLibrary/repo';
import { answerJobLibrary } from '@fastgpt/service/core/jobSearch/library/answer';
import { withJobModelLease } from '@fastgpt/service/core/jobSearch/modelLease';

/** 全库原生混合检索后按已授权归档元数据关联来源；不重新抓取网页，也不依赖8小时快照。 */
async function handler(req: ApiRequestProps, res: ApiResponseType) {
  const auth = await parseHeaderCert({ req, authToken: true });
  if (req.method !== 'POST') throw new UserError('仅支持 POST');
  const { body } = parseApiInput({ req, bodySchema: JobLibraryAskSchema });
  const actor = { teamId: auth.teamId, tmbId: auth.tmbId, isRoot: !!auth.isRoot };
  await authJobLibrary({ actor, datasetId: body.datasetId });
  const controller = new AbortController();
  const disconnect = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.once('close', disconnect);
  try {
    return await withJobModelLease({
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]),
      fn: async (signal) => {
        const params = DatasetSearchParamsSchema.parse({
          scope: { datasetIds: [body.datasetId] },
          query: { text: body.question },
          retrieval: { mode: 'mixedRecall' },
          rerank: { enabled: false },
          queryExtension: { enabled: false },
          result: { topk: 12, similarity: 0 }
        });
        const recalled = await searchDatasetForApi({ params, auth });
        signal.throwIfAborted();
        const rows = await injectRepo(JobLibraryRepoToken).findJobs({
          teamId: actor.teamId,
          tmbId: actor.tmbId,
          datasetId: body.datasetId,
          collectionIds: [...new Set(recalled.list.map((hit) => hit.collectionId))]
        });
        const hits = recalled.list.flatMap((hit) => {
          const row = rows.find((row) => row._id === hit.collectionId);
          const text = [hit.q, hit.a].filter(Boolean).join('\n');
          return row && text ? [{ id: hit.id, job: row.metadata.jobAssistant.job, text }] : [];
        });
        const result = await answerJobLibrary({
          datasetId: body.datasetId,
          question: body.question,
          hits,
          searchMode: recalled.meta.searchMode,
          signal
        });
        return JobLibraryAnswerSchema.parse({
          ...result,
          durationMs: result.durationMs + recalled.meta.durationMs
        });
      }
    });
  } finally {
    res.off('close', disconnect);
  }
}
export default NextAPI(handler);
