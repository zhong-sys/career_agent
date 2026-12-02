import { z } from 'zod';
export const JobEmbeddingVectorSchema = z
  .array(z.number().finite().min(-1000000).max(1000000))
  .min(1)
  .max(2048)
  .refine((vector) => vector.some((value) => value !== 0), { message: 'Zero embedding vector' });

export const JobKnowledgeMetaSchema = z.object({
  id: z.uuid(),
  jobCount: z.number().int().min(1).max(20),
  jobIds: z.array(z.string()).max(20).optional(),
  chunkCount: z.number().int().min(1).max(160),
  expiresAt: z.iso.datetime(),
  mode: z.enum(['lexical', 'hybrid']),
  truncated: z.boolean(),
  coverage: z.literal('latest_batch')
});
export type JobKnowledgeMeta = z.infer<typeof JobKnowledgeMetaSchema>;
export const JobChunkSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{24}$/),
  jobId: z.string(),
  text: z.string().min(1).max(750),
  order: z.number().int().nonnegative()
});
export type JobChunk = z.infer<typeof JobChunkSchema>;
export const JobAgentPlanSchema = z.object({
  tool: z.enum(['hybrid_search', 'compare_jobs', 'clarify']),
  query: z.string().min(1).max(180),
  jobIds: z.array(z.string()).max(2)
});
export type JobAgentPlan = z.infer<typeof JobAgentPlanSchema>;
export const JobToolTraceSchema = z.object({
  tool: z.string().max(60),
  status: z.enum(['ok', 'fallback', 'skipped']),
  durationMs: z.number().nonnegative(),
  count: z.number().int().nonnegative().optional(),
  message: z.string().max(300)
});
export type JobToolTrace = z.infer<typeof JobToolTraceSchema>;
export const AskJobKnowledgeInputSchema = z.object({
  knowledgeId: z.uuid(),
  question: z.string().trim().min(2).max(800)
});
export type AskJobKnowledgeInput = z.infer<typeof AskJobKnowledgeInputSchema>;
export const JobEvidenceSchema = z.object({
  chunkId: z.string(),
  jobId: z.string(),
  title: z.string(),
  company: z.string(),
  url: z.url(),
  quote: z.string().min(1).max(300)
});
export type JobEvidence = z.infer<typeof JobEvidenceSchema>;
export const JobAnswerPointSchema = z.object({
  text: z.string().max(300),
  citations: z.array(JobEvidenceSchema).min(1).max(3)
});
export type JobAnswerPoint = z.infer<typeof JobAnswerPointSchema>;
export const JobRecallHitSchema = z.object({
  chunkId: z.string(),
  jobId: z.string(),
  title: z.string(),
  excerpt: z.string(),
  lexicalScore: z.number(),
  vectorScore: z.number().optional(),
  fusionScore: z.number()
});
export const AskJobKnowledgeResultSchema = z.object({
  knowledge: JobKnowledgeMetaSchema,
  plan: JobAgentPlanSchema,
  status: z.enum(['answered', 'insufficient_evidence', 'extractive', 'clarify']),
  answer: z.string().max(1500),
  points: z.array(JobAnswerPointSchema).max(5),
  retrieval: z.object({
    mode: z.enum(['lexical', 'hybrid']),
    embeddingModel: z.string().optional(),
    reranked: z.boolean(),
    hits: z.array(JobRecallHitSchema).max(4)
  }),
  trace: z.array(JobToolTraceSchema).max(12),
  warnings: z.array(z.string()).max(20),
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
export type AskJobKnowledgeResult = z.infer<typeof AskJobKnowledgeResultSchema>;
