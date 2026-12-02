import type { OpenAPIPath } from '../../type';
import { DevApiTagsMap } from '../../tag';
import { SearchJobsBodySchema, SearchJobsResponseSchema } from './api';
import { AskJobKnowledgeBodySchema, AskJobKnowledgeResponseSchema } from './rag';
import { JobLibraryPath } from './library';
import { JobResumePath } from './resume';

export const JobSearchPath: OpenAPIPath = {
  ...JobLibraryPath,
  ...JobResumePath,
  '/core/jobSearch/ask': {
    post: {
      summary: '岗位知识 RAG 问答',
      description: '仅本人本团队快照可访问；模型只调用固定检索工具，引用必须能回溯原文。',
      tags: [DevApiTagsMap.commonOther],
      requestBody: { content: { 'application/json': { schema: AskJobKnowledgeBodySchema } } },
      responses: {
        200: {
          description: '证据问答、召回结果与工具记录',
          content: { 'application/json': { schema: AskJobKnowledgeResponseSchema } }
        }
      }
    }
  },
  '/core/jobSearch/search': {
    post: {
      summary: '本地模型规划、多来源岗位检索与整理',
      description: '仅站内登录用户可调用。来源受限或模型失败时保留明确状态，不自动投递。',
      tags: [DevApiTagsMap.commonOther],
      requestBody: { content: { 'application/json': { schema: SearchJobsBodySchema } } },
      responses: {
        200: {
          description: '真实岗位、查询时间及来源限制',
          content: { 'application/json': { schema: SearchJobsResponseSchema } }
        }
      }
    }
  }
};
