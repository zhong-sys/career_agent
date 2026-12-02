import { Schema } from 'mongoose';
import { defineMongoCollection } from '../../../mongo/collection';
export type JobLibraryMongoDoc = {
  _id: unknown;
  teamId: unknown;
  tmbId: unknown;
  datasetId: unknown;
  metadata?: unknown;
};
/** 原生 dataset_collections 的只读视图；复用现有索引，不新建集合或索引。 */
export const jobLibraryCollection = defineMongoCollection<JobLibraryMongoDoc>({
  name: 'dataset_collections',
  modelName: 'dal_job_library_view',
  datasource: 'main',
  schema: new Schema(
    {
      teamId: Schema.Types.ObjectId,
      tmbId: Schema.Types.ObjectId,
      datasetId: Schema.Types.ObjectId,
      metadata: Schema.Types.Mixed
    },
    { strict: false, versionKey: false }
  )
});
