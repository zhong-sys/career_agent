import { NextAPI } from '@/service/middleware/entry';
import type { ApiRequestProps, ApiResponseType } from '@fastgpt/next/type';
import { parseHeaderCert } from '@fastgpt/service/support/permission/auth/common';
import { parseApiInput } from '@fastgpt/service/common/zod/requestParseError';
import { MatchInputSchema } from '@fastgpt/global/core/jobSearch/resume/type';
import { DatasetSearchParamsSchema } from '@fastgpt/global/core/dataset/search/type';
import { injectRepo } from '@fastgpt/dal/db/container';
import { JobLibraryRepoToken } from '@fastgpt/dal/db/repos/jobLibrary/repo';
import { authResumeLibrary } from '@/service/core/jobSearch/resume/access';
import { authJobLibrary } from '@/service/core/jobSearch/library/access';
import { searchDatasetForApi } from '@/service/core/dataset/search';
import { runResumeMatchWorkflow } from '@fastgpt/service/core/jobSearch/resume/workflow';
import { UserError } from '@fastgpt/global/common/error/utils';

/** 本人所选私有简历与归档岗位的原生双库匹配。 */
async function handler(req: ApiRequestProps, res: ApiResponseType) {
  const auth = await parseHeaderCert({ req, authToken: true });
  if (req.method !== 'POST') throw new UserError('仅支持 POST');
  const { body } = parseApiInput({ req, bodySchema: MatchInputSchema });
  const actor = { teamId: auth.teamId, tmbId: auth.tmbId, isRoot: auth.isRoot };
  const repo = injectRepo(JobLibraryRepoToken);
  const load = async () => {
    await authResumeLibrary({ actor, datasetId: body.resumeDatasetId });
    await authJobLibrary({ actor, datasetId: body.jobDatasetId });
    const resume = await repo.getResume({
      teamId: actor.teamId,
      tmbId: actor.tmbId,
      datasetId: body.resumeDatasetId,
      collectionId: body.resumeCollectionId
    });
    const [job] = await repo.findJobs({
      teamId: actor.teamId,
      tmbId: actor.tmbId,
      datasetId: body.jobDatasetId,
      collectionIds: [body.jobCollectionId]
    });
    if (!resume || !job) throw new UserError('所选简历或岗位不存在，或不属于当前用户');
    return { resume, job };
  };
  const selected = await load();
  const controller = new AbortController();
  const disconnect = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.once('close', disconnect);
  try {
    return await runResumeMatchWorkflow({
      actor,
      input: body,
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(150000)]),
      deps: {
        loadDocuments: async () => {
          const { resume, job } = await load();
          return {
            jobTitle: job.metadata.jobAssistant.job.title,
            jobHash: job.metadata.jobAssistant.hash,
            resumeHash: resume.metadata.jobResume.hash
          };
        },
        recall: async (kind) => {
          const datasetId = kind === 'job' ? body.jobDatasetId : body.resumeDatasetId;
          const collectionId = kind === 'job' ? body.jobCollectionId : body.resumeCollectionId;
          const text =
            kind === 'job'
              ? '岗位职责 任职要求 技能 熟悉 负责'
              : selected.job.metadata.jobAssistant.job.description.slice(0, 1000);
          const params = DatasetSearchParamsSchema.parse({
            scope: { datasetIds: [datasetId] },
            query: { text },
            retrieval: { mode: 'mixedRecall' },
            rerank: { enabled: false },
            queryExtension: { enabled: false },
            result: { topk: 8, similarity: 0 }
          });
          const result = await searchDatasetForApi({
            params,
            auth,
            readableCollectionIds: [collectionId]
          });
          return result.list.map((hit) => ({
            id: hit.id,
            text: [hit.q, hit.a].filter(Boolean).join('\n')
          }));
        }
      }
    });
  } finally {
    res.off('close', disconnect);
  }
}
export default NextAPI(handler);
