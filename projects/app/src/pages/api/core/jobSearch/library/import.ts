import { NextAPI } from '@/service/middleware/entry';
import type { ApiRequestProps, ApiResponseType } from '@fastgpt/next/type';
import { authCert } from '@fastgpt/service/support/permission/auth/common';
import { parseApiInput } from '@fastgpt/service/common/zod/requestParseError';
import {
  JobLibraryImportSchema,
  JobLibraryImportResultSchema
} from '@fastgpt/global/core/jobSearch/library/type';
import { JobLibraryService } from '@fastgpt/service/core/jobSearch/library/service';
import { authJobLibrary } from '@/service/core/jobSearch/library/access';
import { UserError } from '@fastgpt/global/common/error/utils';
import { LeaseCache } from '@fastgpt/dal/redis/caches/lease';
import { createCollectionAndInsertData } from '@fastgpt/service/core/dataset/collection/controller';
import { getDatasetModelAuthContext } from '@fastgpt/service/core/dataset/model';
import {
  DatasetCollectionTypeEnum,
  DatasetCollectionDataProcessModeEnum,
  ChunkSettingModeEnum,
  DataChunkSplitModeEnum
} from '@fastgpt/global/core/dataset/constants';

/** 仅导入本人快照中的已核实岗位；单个原生文档原子提交，重试通过稳定来源ID去重。 */
async function handler(req: ApiRequestProps, res: ApiResponseType) {
  const { teamId, tmbId, isRoot } = await authCert({ req, authToken: true });
  if (req.method !== 'POST') throw new UserError('仅支持 POST');
  const { body } = parseApiInput({ req, bodySchema: JobLibraryImportSchema });
  const actor = { teamId, tmbId, isRoot: !!isRoot };
  const dataset = await authJobLibrary({ actor, datasetId: body.datasetId, write: true });
  const modelAuthContext = await getDatasetModelAuthContext({ dataset, ...actor });
  const controller = new AbortController();
  const disconnect = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.once('close', disconnect);
  try {
    return await new LeaseCache().withConcurrency({
      key: `job-library:import:${body.datasetId}`,
      label: 'job-library-import',
      concurrency: 1,
      ttlMs: 30000,
      renewIntervalMs: 10000,
      waitTimeoutMs: 10000,
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]),
      fn: async (context) =>
        JobLibraryImportResultSchema.parse(
          await new JobLibraryService().archive({
            actor,
            input: body,
            signal: context.signal,
            createDocument: async (document) => {
              context.assertValid();
              const created = await createCollectionAndInsertData({
                dataset,
                modelAuthContext,
                rawText: document.text,
                createCollectionParams: {
                  datasetId: body.datasetId,
                  teamId,
                  tmbId,
                  name: `${document.job.title} · ${document.job.company}`.slice(0, 120),
                  type: DatasetCollectionTypeEnum.virtual,
                  rawLink: document.job.url,
                  externalFileId: `job-assistant:${document.job.id}`,
                  metadata: {
                    jobAssistant: {
                      version: 1,
                      job: document.job,
                      hash: document.hash,
                      archivedAt: document.archivedAt
                    }
                  },
                  inheritPermission: true,
                  trainingType: DatasetCollectionDataProcessModeEnum.chunk,
                  chunkSettingMode: ChunkSettingModeEnum.custom,
                  chunkSplitMode: DataChunkSplitModeEnum.size,
                  chunkSize: 500,
                  indexSize: 500,
                  autoIndexes: false,
                  indexPrefixTitle: true
                }
              });
              return created.collectionId;
            }
          })
        )
    });
  } finally {
    res.off('close', disconnect);
  }
}
export default NextAPI(handler);
