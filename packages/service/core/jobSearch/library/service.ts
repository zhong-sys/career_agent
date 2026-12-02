import { createHash } from 'node:crypto';
import { injectRepo } from '@fastgpt/dal/db/container';
import { JobLibraryRepoToken } from '@fastgpt/dal/db/repos/jobLibrary/repo';
import type {
  JobLibraryRepository,
  JobLibraryScope
} from '@fastgpt/dal/db/repos/jobLibrary/repo.type';
import { jobKnowledgeCache } from '@fastgpt/dal/redis/caches/jobKnowledge';
import { UserError } from '@fastgpt/global/common/error/utils';
import { JobListingSchema, type JobListing } from '@fastgpt/global/core/jobSearch/type';
import {
  JobLibraryImportResultSchema,
  JobLibraryListResultSchema,
  type JobLibraryImport,
  type JobLibraryImportResult,
  type JobLibraryList
} from '@fastgpt/global/core/jobSearch/library/type';

/** 导出正文使用来源原始事实；模型推荐理由不是岗位要求，不写入永久知识。 */
export function formatJobLibraryDocument(job: JobListing) {
  const facts = JobListingSchema.parse({ ...job, reason: '' });
  const hash = createHash('sha256').update(JSON.stringify(facts)).digest('hex');
  const text = [
    `岗位：${facts.title}`,
    `公司：${facts.company}`,
    `城市：${facts.city}`,
    `薪资：${facts.salary || '未注明'}`,
    `学历：${facts.education || '未注明'}`,
    `经验：${facts.experience || '未注明'}`,
    `类型：${facts.employmentType ?? 'unknown'}`,
    `安排：${facts.schedule || '未注明'}`,
    `地点：${facts.address || '未注明'}`,
    `刷新：${facts.refreshedAt || '未注明'}`,
    `截止：${facts.deadline || '未注明'}`,
    `来源：${facts.source ?? 'shixiseng'}`,
    `原文链接：${facts.url}`,
    '职责与要求：',
    facts.description
  ].join('\n');
  return { job: facts, hash, text };
}

/** 原生集合负责持久化；归档服务只编排核实快照、重复检测与单岗位提交，不自行写数据库。 */
export class JobLibraryService {
  constructor(private readonly repo: JobLibraryRepository = injectRepo(JobLibraryRepoToken)) {}
  async list({
    actor,
    input
  }: {
    actor: { teamId: string; tmbId: string };
    input: JobLibraryList;
  }) {
    const result = await this.repo.list({
      ...actor,
      datasetId: input.datasetId,
      offset: (input.page - 1) * input.pageSize,
      limit: input.pageSize
    });
    return JobLibraryListResultSchema.parse({
      total: result.total,
      items: result.rows.map((row) => ({ collectionId: row._id, ...row.metadata.jobAssistant }))
    });
  }
  async archive({
    actor,
    input,
    signal,
    createDocument
  }: {
    actor: { teamId: string; tmbId: string };
    input: JobLibraryImport;
    signal: AbortSignal;
    createDocument: (document: {
      job: JobListing;
      hash: string;
      text: string;
      archivedAt: string;
    }) => Promise<string>;
  }): Promise<JobLibraryImportResult> {
    signal.throwIfAborted();
    const entry = await jobKnowledgeCache.get({ actor, id: input.knowledgeId });
    if (!entry) throw new UserError('岗位快照不存在或已过期，请重新查找岗位');
    const ids = [...new Set(input.jobIds)];
    const jobs = ids.map((id) => entry.jobs.find((job) => job.id === id));
    if (jobs.some((job) => !job)) throw new UserError('只能归档本批服务端已核实的岗位');
    if (jobs.some((job) => job?.detailLevel === 'summary' || !job?.description.trim()))
      throw new UserError('缺少详情原文的岗位不能归档为完整知识');
    const scope: JobLibraryScope = {
      teamId: actor.teamId,
      tmbId: actor.tmbId,
      datasetId: input.datasetId
    };
    const existing = await this.repo.findJobs({ ...scope, jobIds: ids });
    const items: JobLibraryImportResult['items'] = [];
    for (const job of jobs as JobListing[]) {
      signal.throwIfAborted();
      const document = formatJobLibraryDocument(job);
      const previous = existing.find((row) => row.metadata.jobAssistant.job.id === job.id);
      if (previous) {
        const unchanged = previous.metadata.jobAssistant.hash === document.hash;
        items.push({
          jobId: job.id,
          title: job.title,
          status: unchanged ? 'duplicate' : 'changed',
          collectionId: previous._id,
          message: unchanged
            ? '已存在相同岗位，未重复入库'
            : '来源内容已变化，保留原归档；请在原生知识库核对并更新'
        });
        continue;
      }
      try {
        const collectionId = await createDocument({
          ...document,
          archivedAt: new Date().toISOString()
        });
        items.push({
          jobId: job.id,
          title: job.title,
          status: 'queued',
          collectionId,
          message: '已永久归档并提交原生索引任务；索引完成前可能无法检索'
        });
      } catch {
        signal.throwIfAborted();
        items.push({
          jobId: job.id,
          title: job.title,
          status: 'failed',
          message: '本岗位未完成入库，可重试；已归档岗位保留'
        });
      }
    }
    return JobLibraryImportResultSchema.parse({ items });
  }
}
