import { NextAPI } from '@/service/middleware/entry';
import type { ApiRequestProps } from '@fastgpt/next/type';
import { authCert } from '@fastgpt/service/support/permission/auth/common';
import { parseApiInput } from '@fastgpt/service/common/zod/requestParseError';
import { ResumeSaveSchema } from '@fastgpt/global/core/jobSearch/resume/type';
import { ResumeLibraryService } from '@fastgpt/service/core/jobSearch/resume/service';
import { authResumeLibrary } from '@/service/core/jobSearch/resume/access';
import { createCollectionAndInsertData } from '@fastgpt/service/core/dataset/collection/controller';
import { getDatasetModelAuthContext } from '@fastgpt/service/core/dataset/model';
import { UserError } from '@fastgpt/global/common/error/utils';
import {
  DatasetCollectionTypeEnum,
  DatasetCollectionDataProcessModeEnum,
  ChunkSettingModeEnum,
  DataChunkSplitModeEnum
} from '@fastgpt/global/core/dataset/constants';

/** 仅确认后的正文以新版本写入私有原生知识库，不覆盖历史版本。 */
async function handler(req: ApiRequestProps) {
  const actor = await authCert({ req, authToken: true });
  if (req.method !== 'POST') throw new UserError('仅支持 POST');
  const { body } = parseApiInput({ req, bodySchema: ResumeSaveSchema });
  const dataset = await authResumeLibrary({ actor, datasetId: body.datasetId, write: true });
  const modelAuthContext = await getDatasetModelAuthContext({ dataset, ...actor });
  return new ResumeLibraryService().save({
    input: body,
    signal: AbortSignal.timeout(90000),
    createDocument: async (document) => {
      const result = await createCollectionAndInsertData({
        dataset,
        modelAuthContext,
        rawText: document.text,
        createCollectionParams: {
          datasetId: body.datasetId,
          teamId: actor.teamId,
          tmbId: actor.tmbId,
          name: document.title,
          type: DatasetCollectionTypeEnum.virtual,
          inheritPermission: true,
          metadata: { jobResume: { version: 1, ...document } },
          trainingType: DatasetCollectionDataProcessModeEnum.chunk,
          chunkSettingMode: ChunkSettingModeEnum.custom,
          chunkSplitMode: DataChunkSplitModeEnum.size,
          chunkSize: 500,
          indexSize: 500,
          autoIndexes: false,
          indexPrefixTitle: false
        }
      });
      return result.collectionId;
    }
  });
}
export default NextAPI(handler);
