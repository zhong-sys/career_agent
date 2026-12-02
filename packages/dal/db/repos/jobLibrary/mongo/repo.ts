import { MongoRepositoryBase } from '../../../mongo/base';
import type { DbRuntime } from '../../../runtime';
import { jobLibraryCollection, type JobLibraryMongoDoc } from './schema';
import { JobLibraryRowSchema, type JobLibraryRepository, type JobLibraryScope } from '../repo.type';
import { ResumeLibraryRowSchema } from '../repo.type';

/** 岗位库元数据查询强制带团队、创建者和目标库；来源筛选不能扩大身份范围。 */
export class MongoJobLibraryRepository
  extends MongoRepositoryBase<JobLibraryMongoDoc, typeof JobLibraryRowSchema>
  implements JobLibraryRepository
{
  constructor(runtime?: DbRuntime) {
    super({ collection: jobLibraryCollection, readSchema: JobLibraryRowSchema, runtime });
  }
  async listResumes({
    teamId,
    tmbId,
    datasetId,
    offset,
    limit
  }: JobLibraryScope & { offset: number; limit: number }) {
    const filter = { teamId, tmbId, datasetId, 'metadata.jobResume.version': 1 };
    const [rows, total] = await Promise.all([
      this.model.find(filter, 'metadata').sort({ _id: -1 }).skip(offset).limit(limit).lean(),
      this.model.countDocuments(filter)
    ]);
    return { rows: this.parseList(rows, ResumeLibraryRowSchema), total };
  }
  async getResume({
    teamId,
    tmbId,
    datasetId,
    collectionId
  }: JobLibraryScope & { collectionId: string }) {
    const row = await this.model
      .findOne(
        { _id: collectionId, teamId, tmbId, datasetId, 'metadata.jobResume.version': 1 },
        'metadata'
      )
      .lean();
    return row ? this.parseRow(row, ResumeLibraryRowSchema) : undefined;
  }
  async list({
    teamId,
    tmbId,
    datasetId,
    offset,
    limit
  }: JobLibraryScope & { offset: number; limit: number }) {
    const filter = { teamId, tmbId, datasetId, 'metadata.jobAssistant.version': 1 };
    const [rows, total] = await Promise.all([
      this.model.find(filter, 'metadata').sort({ _id: -1 }).skip(offset).limit(limit).lean(),
      this.model.countDocuments(filter)
    ]);
    return { rows: this.parseList(rows, JobLibraryRowSchema), total };
  }
  async findJobs({
    jobIds,
    collectionIds,
    teamId,
    tmbId,
    datasetId
  }: JobLibraryScope & { jobIds?: string[]; collectionIds?: string[] }) {
    if (!jobIds?.length && !collectionIds?.length) return [];
    const rows = await this.model
      .find(
        {
          teamId,
          tmbId,
          datasetId,
          'metadata.jobAssistant.version': 1,
          ...(jobIds ? { 'metadata.jobAssistant.job.id': { $in: jobIds } } : {}),
          ...(collectionIds ? { _id: { $in: collectionIds } } : {})
        },
        'metadata'
      )
      .limit(100)
      .lean();
    return this.parseList(rows, JobLibraryRowSchema);
  }
}
