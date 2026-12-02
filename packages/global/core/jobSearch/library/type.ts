import { z } from 'zod';
import { JobListingSchema } from '../type';
import { JobAnswerPointSchema } from '../rag/type';
import { ObjectIdSchema } from '../../../common/type/mongo';

export const JobLibraryDocumentSchema = z.object({
  collectionId: ObjectIdSchema,
  job: JobListingSchema,
  hash: z.string().length(64),
  archivedAt: z.iso.datetime()
});
export type JobLibraryDocument = z.infer<typeof JobLibraryDocumentSchema>;
export const JobLibraryScopeSchema = z.object({ datasetId: ObjectIdSchema });
export type JobLibraryScope = z.infer<typeof JobLibraryScopeSchema>;
export const JobLibraryImportSchema = JobLibraryScopeSchema.extend({
  knowledgeId: z.uuid(),
  jobIds: z.array(z.string().min(1)).min(1).max(20)
});
export type JobLibraryImport = z.infer<typeof JobLibraryImportSchema>;
export const JobLibraryImportResultSchema = z.object({
  items: z
    .array(
      z.object({
        jobId: z.string(),
        title: z.string(),
        status: z.enum(['queued', 'duplicate', 'changed', 'failed']),
        collectionId: ObjectIdSchema.optional(),
        message: z.string()
      })
    )
    .max(20)
});
export type JobLibraryImportResult = z.infer<typeof JobLibraryImportResultSchema>;
export const JobLibraryListSchema = JobLibraryScopeSchema.extend({
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(50).default(20)
});
export type JobLibraryList = z.infer<typeof JobLibraryListSchema>;
export const JobLibraryListResultSchema = z.object({
  total: z.number().int().nonnegative(),
  items: z.array(JobLibraryDocumentSchema).max(50)
});
export type JobLibraryListResult = z.infer<typeof JobLibraryListResultSchema>;
export const JobLibraryAskSchema = JobLibraryScopeSchema.extend({
  question: z.string().trim().min(2).max(800)
});
export type JobLibraryAsk = z.infer<typeof JobLibraryAskSchema>;
export const JobLibraryAnswerSchema = z.object({
  datasetId: ObjectIdSchema,
  status: z.enum(['answered', 'extractive', 'insufficient_evidence']),
  answer: z.string().max(1500),
  points: z.array(JobAnswerPointSchema).max(4),
  recallCount: z.number().int().nonnegative(),
  searchMode: z.string(),
  durationMs: z.number().nonnegative(),
  warnings: z.array(z.string())
});
export type JobLibraryAnswer = z.infer<typeof JobLibraryAnswerSchema>;
export const JobLibrarySetupSchema = z.object({
  ready: z.boolean(),
  canInitialize: z.boolean(),
  agentModelId: z.string().optional(),
  vectorModelId: z.string().optional()
});
export type JobLibrarySetup = z.infer<typeof JobLibrarySetupSchema>;
