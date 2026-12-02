import { z } from 'zod';
import { JobListingSchema } from '@fastgpt/global/core/jobSearch/type';
import { EntityIdSchema } from '@fastgpt/global/common/string/entityId';
import { ResumeDocumentSchema } from '@fastgpt/global/core/jobSearch/resume/type';

/** 只读原生集合中的岗位归档元数据；不拥有或重建 Dataset 的存储结构。 */
export const JobLibraryRowSchema = z.object({
  _id: EntityIdSchema,
  metadata: z.object({
    jobAssistant: z.object({
      version: z.literal(1),
      job: JobListingSchema,
      hash: z.string().length(64),
      archivedAt: z.iso.datetime()
    })
  })
});
export type JobLibraryRow = z.infer<typeof JobLibraryRowSchema>;
export type JobLibraryScope = { teamId: string; tmbId: string; datasetId: string };
export const ResumeLibraryRowSchema = z.object({
  _id: EntityIdSchema,
  metadata: z.object({
    jobResume: ResumeDocumentSchema.omit({ collectionId: true }).extend({ version: z.literal(1) })
  })
});
export type ResumeLibraryRow = z.infer<typeof ResumeLibraryRowSchema>;
export type JobLibraryRepository = {
  listResumes: (
    params: JobLibraryScope & { offset: number; limit: number }
  ) => Promise<{ rows: ResumeLibraryRow[]; total: number }>;
  getResume: (
    params: JobLibraryScope & { collectionId: string }
  ) => Promise<ResumeLibraryRow | undefined>;
  list: (
    params: JobLibraryScope & { offset: number; limit: number }
  ) => Promise<{ rows: JobLibraryRow[]; total: number }>;
  findJobs: (
    params: JobLibraryScope & { jobIds?: string[]; collectionIds?: string[] }
  ) => Promise<JobLibraryRow[]>;
};
