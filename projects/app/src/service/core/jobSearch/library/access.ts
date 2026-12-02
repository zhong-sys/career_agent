import { authDatasetByTmbId } from '@fastgpt/service/support/permission/dataset/auth';
import { DatasetTypeEnum } from '@fastgpt/global/core/dataset/constants';
import { ReadPermissionVal, WritePermissionVal } from '@fastgpt/global/support/permission/constant';
import { UserError } from '@fastgpt/global/common/error/utils';

/** 求职岗位库限定当前团队本人创建的普通知识库，平台 ACL 检查仍然执行。 */
export async function authJobLibrary({
  actor,
  datasetId,
  write = false
}: {
  actor: { teamId: string; tmbId: string; isRoot: boolean };
  datasetId: string;
  write?: boolean;
}) {
  const { dataset } = await authDatasetByTmbId({
    tmbId: actor.tmbId,
    isRoot: actor.isRoot,
    datasetId,
    per: write ? WritePermissionVal : ReadPermissionVal
  });
  if (
    String(dataset.teamId) !== actor.teamId ||
    String(dataset.tmbId) !== actor.tmbId ||
    dataset.type !== DatasetTypeEnum.dataset
  )
    throw new UserError('请选择本人创建的普通知识库');
  return dataset;
}
