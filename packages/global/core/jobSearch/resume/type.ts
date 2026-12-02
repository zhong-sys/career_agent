import { z } from 'zod';
import { ObjectIdSchema } from '../../../common/type/mongo';

export const ResumeTextSchema = z.string().trim().min(30).max(24000);
export const ResumeDocumentSchema = z.object({
  collectionId: ObjectIdSchema,
  title: z.string().trim().min(1).max(80),
  text: ResumeTextSchema,
  hash: z.string().length(64),
  confirmedAt: z.iso.datetime()
});
export type ResumeDocument = z.infer<typeof ResumeDocumentSchema>;
export const ResumeScopeSchema = z.object({ datasetId: ObjectIdSchema });
export type ResumeScope = z.infer<typeof ResumeScopeSchema>;
export const ResumeParseSchema = z.object({
  filename: z.string().min(1).max(180),
  base64: z.string().min(1).max(2796204)
});
export type ResumeParse = z.infer<typeof ResumeParseSchema>;
export const ResumePreviewSchema = z.object({ title: z.string().max(80), text: ResumeTextSchema });
export type ResumePreview = z.infer<typeof ResumePreviewSchema>;
export const ResumeSaveSchema = ResumeScopeSchema.extend({
  title: z.string().trim().min(1).max(80),
  text: ResumeTextSchema,
  confirmed: z.literal(true)
});
export type ResumeSave = z.infer<typeof ResumeSaveSchema>;
export const ResumeSaveResultSchema = z.object({
  collectionId: ObjectIdSchema,
  status: z.literal('queued')
});
export type ResumeSaveResult = z.infer<typeof ResumeSaveResultSchema>;
export const ResumeListSchema = ResumeScopeSchema.extend({
  page: z.number().int().min(1).default(1)
});
export type ResumeList = z.infer<typeof ResumeListSchema>;
export const ResumeListResultSchema = z.object({
  total: z.number().int().nonnegative(),
  items: z.array(ResumeDocumentSchema).max(20)
});
export type ResumeListResult = z.infer<typeof ResumeListResultSchema>;
export const MatchInputSchema = z
  .object({
    resumeDatasetId: ObjectIdSchema,
    resumeCollectionId: ObjectIdSchema,
    jobDatasetId: ObjectIdSchema,
    jobCollectionId: ObjectIdSchema
  })
  .refine((value) => value.resumeDatasetId !== value.jobDatasetId, {
    message: '简历和岗位必须来自两个独立知识库'
  });
export type MatchInput = z.infer<typeof MatchInputSchema>;
export const MatchEvidenceSchema = z.object({
  id: z.string(),
  kind: z.enum(['job', 'resume']),
  collectionId: ObjectIdSchema,
  text: z.string().min(1).max(240),
  title: z.string().max(180)
});
export type MatchEvidence = z.infer<typeof MatchEvidenceSchema>;
export const MatchDraftSchema = z.object({
  items: z
    .array(
      z.object({
        status: z.enum(['supported', 'partial', 'not_found']),
        jobEvidenceIds: z.array(z.string()).min(1).max(2),
        resumeEvidenceIds: z.array(z.string()).max(2)
      })
    )
    .max(6)
});
export type MatchDraft = z.infer<typeof MatchDraftSchema>;
export const MatchAssessmentSchema = z.object({
  score: z.number().int().min(0).max(100),
  level: z.enum(['good_fit', 'partial_fit', 'low_fit', 'needs_review']),
  recommendation: z.string().max(300),
  evaluated: z.number().int().min(1).max(6),
  criteria: z
    .array(
      z.object({
        evidence: MatchEvidenceSchema,
        status: z.enum(['supported', 'partial', 'not_found', 'unassessed']),
        hardRequirement: z.boolean()
      })
    )
    .min(1)
    .max(6),
  actions: z.array(z.object({ evidenceId: z.string(), text: z.string().max(400) })).max(3)
});
export type MatchAssessment = z.infer<typeof MatchAssessmentSchema>;
export const MatchResultSchema = z.object({
  status: z.enum(['completed', 'insufficient_evidence', 'failed']),
  summary: z.string().max(400),
  items: z
    .array(
      z.object({
        requirement: z.string().max(500),
        status: z.enum(['supported', 'partial', 'not_found']),
        explanation: z.string().max(300),
        jobEvidence: z.array(MatchEvidenceSchema).min(1).max(2),
        resumeEvidence: z.array(MatchEvidenceSchema).max(2)
      })
    )
    .max(6),
  recall: z.object({ job: z.number().int().nonnegative(), resume: z.number().int().nonnegative() }),
  // 新增的派生报告不落库；旧响应没有评分时保留缺失，不推断为0分。
  assessment: MatchAssessmentSchema.optional(),
  workflow: z
    .object({
      engine: z.literal('fastgpt'),
      runId: z.string(),
      nodes: z
        .array(
          z.object({
            nodeId: z.string(),
            name: z.string(),
            status: z.enum(['success', 'failed', 'skipped']),
            durationMs: z.number().nonnegative()
          })
        )
        .max(10)
    })
    .optional()
});
export type MatchResult = z.infer<typeof MatchResultSchema>;
