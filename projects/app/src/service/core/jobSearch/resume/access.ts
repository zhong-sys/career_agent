import { authJobLibrary } from '../library/access';
import { UserError } from '@fastgpt/global/common/error/utils';

/** 简历入口要求独立私有库；不把继承团队权限的岗位库当作个人简历库。 */
export async function authResumeLibrary(props: Parameters<typeof authJobLibrary>[0]) {
  const dataset = await authJobLibrary(props);
  if (dataset.inheritPermission !== false)
    throw new UserError('简历必须使用本人创建且不继承团队权限的独立私有知识库');
  return dataset;
}
