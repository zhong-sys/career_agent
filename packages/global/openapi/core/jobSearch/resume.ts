import type { OpenAPIPath } from '../../type';
import { DevApiTagsMap } from '../../tag';
import {
  ResumeParseSchema,
  ResumePreviewSchema,
  ResumeSaveSchema,
  ResumeSaveResultSchema,
  ResumeListSchema,
  ResumeListResultSchema,
  MatchInputSchema,
  MatchResultSchema
} from '../../../core/jobSearch/resume/type';

/** API: 简历预览/确认入库/列表/匹配。Routes: POST /core/jobSearch/resume/{parse,save,list,match}。
 * Description: 本人私有简历库与岗位库；仅内部产品接口。Tags: 基础功能其他。
 */
export const JobResumePath: OpenAPIPath = {
  '/core/jobSearch/resume/parse': {
    post: {
      summary: '本机PDF/DOCX简历纯文本预览',
      tags: [DevApiTagsMap.commonOther],
      requestBody: { content: { 'application/json': { schema: ResumeParseSchema } } },
      responses: {
        200: {
          description: '尚未持久化的编辑预览',
          content: { 'application/json': { schema: ResumePreviewSchema } }
        }
      }
    }
  },
  '/core/jobSearch/resume/save': {
    post: {
      summary: '确认正文后归档新简历版本',
      tags: [DevApiTagsMap.commonOther],
      requestBody: { content: { 'application/json': { schema: ResumeSaveSchema } } },
      responses: {
        200: {
          description: '已提交原生索引任务，未承诺完成索引',
          content: { 'application/json': { schema: ResumeSaveResultSchema } }
        }
      }
    }
  },
  '/core/jobSearch/resume/list': {
    post: {
      summary: '分页读取本人私有简历版本',
      tags: [DevApiTagsMap.commonOther],
      requestBody: { content: { 'application/json': { schema: ResumeListSchema } } },
      responses: {
        200: {
          description: '仅本人私有库',
          content: { 'application/json': { schema: ResumeListResultSchema } }
        }
      }
    }
  },
  '/core/jobSearch/resume/match': {
    post: {
      summary: '原生Workflow双库检索、匹配与引用校验',
      tags: [DevApiTagsMap.commonOther],
      requestBody: { content: { 'application/json': { schema: MatchInputSchema } } },
      responses: {
        200: {
          description:
            '证据匹配分、投递建议、评分依据、改进动作与真实节点运行状态；分数不代表录用概率',
          content: { 'application/json': { schema: MatchResultSchema } }
        }
      }
    }
  }
};
