import { randomUUID } from 'node:crypto';
import {
  jobKnowledgeCache,
  type JobKnowledgeActor,
  type JobKnowledgeEntry
} from '@fastgpt/dal/redis/caches/jobKnowledge';
import type { JobSearchResult } from '@fastgpt/global/core/jobSearch/type';
import {
  JobKnowledgeMetaSchema,
  type JobKnowledgeMeta
} from '@fastgpt/global/core/jobSearch/rag/type';
import { chunkJobDocuments } from './retrieval';

/** 快照状态由实际向量与分块推导，不把尚未执行的 Embedding 标为完成。 */
export function getJobKnowledgeMeta(entry: JobKnowledgeEntry): JobKnowledgeMeta {
  return JobKnowledgeMetaSchema.parse({
    id: entry.id,
    jobCount: entry.jobs.length,
    jobIds: entry.jobs.map((job) => job.id),
    chunkCount: entry.chunks.length,
    expiresAt: entry.expiresAt,
    mode: entry.vectors ? 'hybrid' : 'lexical',
    truncated: entry.truncated,
    coverage: 'latest_batch'
  });
}

/** 只接收服务端刚核实的岗位，缓存失败保留原检索结果；客户端不能上传岗位冒充知识来源。 */
export async function attachJobKnowledge({
  actor,
  result,
  conditions
}: {
  actor: JobKnowledgeActor;
  result: JobSearchResult;
  conditions: { city: string; keyword: string };
}): Promise<JobSearchResult> {
  if (!result.jobs.length) return result;
  const docs = chunkJobDocuments(result.jobs);
  const now = Date.now();
  const entry: JobKnowledgeEntry = {
    version: 1,
    id: randomUUID(),
    actor,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 8 * 3600000).toISOString(),
    conditions,
    ...docs,
    turns: []
  };
  try {
    await jobKnowledgeCache.create(entry);
    return { ...result, knowledge: getJobKnowledgeMeta(entry) };
  } catch {
    return {
      ...result,
      warnings: [...result.warnings, '岗位知识快照暂未保存，本次仍可查看岗位，RAG 问答暂不可用。']
    };
  }
}
