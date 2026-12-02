import type { OpenAPIPath } from '../../type';
import { DevApiTagsMap } from '../../tag';
import {
  JobLibrarySetupSchema,
  JobLibraryImportSchema,
  JobLibraryImportResultSchema,
  JobLibraryListSchema,
  JobLibraryListResultSchema,
  JobLibraryAskSchema,
  JobLibraryAnswerSchema
} from '../../../core/jobSearch/library/type';

/**
 * API: 原生岗位知识库初始化、归档、列表和问答
 * Routes: /api/core/jobSearch/library/{setup,import,list,ask}
 * Methods: GET/POST setup, POST import/list/ask
 * Description: 初始化仅登记现有本机模型；永久岗位来源于本人服务端快照，读取与问答同时校验原生 Dataset ACL 和创建者。
 * Tags: ['基础功能其他']；内部接口，不生成公开 SDK。
 */
export const JobLibraryPath: OpenAPIPath = {
  '/core/jobSearch/library/setup': {
    get: {
      summary: '检查本地原生知识库模型',
      tags: [DevApiTagsMap.commonOther],
      responses: {
        200: {
          description: '就绪状态与模型ID',
          content: { 'application/json': { schema: JobLibrarySetupSchema } }
        }
      }
    },
    post: {
      summary: '管理员登记现有本地知识库模型',
      tags: [DevApiTagsMap.commonOther],
      responses: {
        200: {
          description: '不覆盖既有配置的登记结果',
          content: { 'application/json': { schema: JobLibrarySetupSchema } }
        }
      }
    }
  },
  '/core/jobSearch/library/import': {
    post: {
      summary: '归档已核实岗位并提交原生索引任务',
      tags: [DevApiTagsMap.commonOther],
      requestBody: { content: { 'application/json': { schema: JobLibraryImportSchema } } },
      responses: {
        200: {
          description: '逐岗位提交、重复、变更和失败状态；queued不表示索引已完成',
          content: { 'application/json': { schema: JobLibraryImportResultSchema } }
        }
      }
    }
  },
  '/core/jobSearch/library/list': {
    post: {
      summary: '分页读取本人永久归档岗位',
      tags: [DevApiTagsMap.commonOther],
      requestBody: { content: { 'application/json': { schema: JobLibraryListSchema } } },
      responses: {
        200: {
          description: '归档岗位，不依赖Redis快照有效期',
          content: { 'application/json': { schema: JobLibraryListResultSchema } }
        }
      }
    }
  },
  '/core/jobSearch/library/ask': {
    post: {
      summary: '跨批次原生知识库混合检索与引用问答',
      tags: [DevApiTagsMap.commonOther],
      requestBody: { content: { 'application/json': { schema: JobLibraryAskSchema } } },
      responses: {
        200: {
          description: '原生召回证据及校验后的回答',
          content: { 'application/json': { schema: JobLibraryAnswerSchema } }
        }
      }
    }
  }
};
