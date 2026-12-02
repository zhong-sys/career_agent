import { z } from 'zod';
import { JobListingSchema, JobSearchInputSchema } from '@fastgpt/global/core/jobSearch/type';
import { JobChunkSchema, JobEmbeddingVectorSchema } from '@fastgpt/global/core/jobSearch/rag/type';
import { createRedisLogicalKey, redisCacheAdapter, type RedisCacheAdapter } from '../adapter';

export const JobKnowledgeActorSchema = z.object({
  teamId: z.string().min(1),
  tmbId: z.string().min(1)
});
export type JobKnowledgeActor = z.infer<typeof JobKnowledgeActorSchema>;
const JobKnowledgeStateSchema = z.object({
  embeddingModel: z.string().optional(),
  vectors: z.array(JobEmbeddingVectorSchema).max(160).optional(),
  turns: z
    .array(
      z.object({
        question: z.string().max(800),
        answer: z.string().max(1500),
        jobIds: z.array(z.string()).max(20).optional()
      })
    )
    .max(6)
});
export const JobKnowledgeEntrySchema = z
  .object({
    version: z.literal(1),
    id: z.uuid(),
    actor: JobKnowledgeActorSchema,
    createdAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
    conditions: JobSearchInputSchema.pick({ city: true, keyword: true }),
    jobs: z.array(JobListingSchema).min(1).max(20),
    chunks: z.array(JobChunkSchema).min(1).max(160),
    truncated: z.boolean(),
    ...JobKnowledgeStateSchema.shape
  })
  .superRefine((value, ctx) => {
    const ids = new Set(value.jobs.map((job) => job.id));
    if (value.turns.some((turn) => turn.jobIds?.some((id) => !ids.has(id))))
      ctx.addIssue({ code: 'custom', message: 'Invalid conversation job scope' });
    if (
      value.chunks.some((chunk) => !ids.has(chunk.jobId)) ||
      new Set(value.chunks.map((chunk) => chunk.id)).size !== value.chunks.length
    )
      ctx.addIssue({ code: 'custom', message: 'Invalid knowledge chunk references' });
    if (
      value.vectors &&
      (value.vectors.length !== value.chunks.length ||
        !value.embeddingModel ||
        value.vectors.some(
          (vector) => vector.length !== value.vectors![0].length || !vector.some((v) => v !== 0)
        ))
    )
      ctx.addIssue({ code: 'custom', message: 'Invalid knowledge vectors' });
  });
export type JobKnowledgeEntry = z.infer<typeof JobKnowledgeEntrySchema>;

/** 岗位知识短期快照；身份进入 key 与值双重校验，过期、损坏及越权均不返回数据。 */
export class JobKnowledgeCache {
  constructor(
    private readonly redis: Pick<
      RedisCacheAdapter,
      'get' | 'set' | 'setIfAbsent'
    > = redisCacheAdapter
  ) {}
  private key({ actor, id }: { actor: JobKnowledgeActor; id: string }) {
    const owner = JobKnowledgeActorSchema.parse(actor);
    return createRedisLogicalKey({
      namespace: 'job-knowledge',
      version: 1,
      segments: [owner.teamId, owner.tmbId, z.uuid().parse(id)]
    });
  }
  async get(input: {
    actor: JobKnowledgeActor;
    id: string;
  }): Promise<JobKnowledgeEntry | undefined> {
    const raw = await this.redis.get(this.key(input));
    if (!raw || Buffer.byteLength(raw, 'utf8') > 8 * 1024 * 1024) return;
    let parsed;
    try {
      parsed = JobKnowledgeEntrySchema.safeParse(JSON.parse(raw));
    } catch {
      return;
    }
    if (!parsed.success) return;
    const entry = parsed.data;
    if (
      entry.id !== input.id ||
      entry.actor.teamId !== input.actor.teamId ||
      entry.actor.tmbId !== input.actor.tmbId ||
      Date.parse(entry.expiresAt) <= Date.now()
    )
      return;
    return entry;
  }
  private serialize(value: JobKnowledgeEntry) {
    const entry = JobKnowledgeEntrySchema.parse(value);
    const ttlMs = Date.parse(entry.expiresAt) - Date.now();
    const raw = JSON.stringify(entry);
    if (
      ttlMs <= 0 ||
      ttlMs > 8 * 3600000 + 1000 ||
      Buffer.byteLength(raw, 'utf8') > 8 * 1024 * 1024
    )
      throw new Error('JOB_KNOWLEDGE_LIMIT');
    return { entry, ttlMs, raw };
  }
  /** 原始快照只允许创建一次，重复 UUID 不能覆盖既有岗位事实。 */
  async create(value: JobKnowledgeEntry): Promise<void> {
    const { entry, ttlMs, raw } = this.serialize(value);
    const created = await this.redis.setIfAbsent({
      key: this.key({ actor: entry.actor, id: entry.id }),
      value: raw,
      ttlSeconds: Math.ceil(ttlMs / 1000)
    });
    if (!created) throw new Error('JOB_KNOWLEDGE_EXISTS');
  }
  /** 只更新向量和短期记忆；岗位、分块、身份与到期时间从旧快照保留，防止续写改变事实。 */
  async update({
    actor,
    id,
    state
  }: {
    actor: JobKnowledgeActor;
    id: string;
    state: z.infer<typeof JobKnowledgeStateSchema>;
  }): Promise<JobKnowledgeEntry> {
    const previous = await this.get({ actor, id });
    if (!previous) throw new Error('JOB_KNOWLEDGE_UNAVAILABLE');
    const { entry, ttlMs, raw } = this.serialize({
      ...previous,
      ...JobKnowledgeStateSchema.parse(state)
    });
    await this.redis.set({
      key: this.key({ actor: entry.actor, id: entry.id }),
      value: raw,
      ttlMs
    });
    return entry;
  }
}
export const jobKnowledgeCache = new JobKnowledgeCache();
