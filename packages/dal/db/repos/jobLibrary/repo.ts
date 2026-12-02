import { defineRepoToken } from '../../container';
import type { JobLibraryRepository } from './repo.type';
import { MongoJobLibraryRepository } from './mongo/repo';
/** 依托原生 Mongo Dataset 元数据；当前不声称支持纯 OceanBase 的 Dataset。 */
export const JobLibraryRepoToken = defineRepoToken<JobLibraryRepository>('JobLibraryRepository', {
  mongo: (runtime) => new MongoJobLibraryRepository(runtime)
});
