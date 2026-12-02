import type { z } from 'zod';
import {
  AskJobKnowledgeInputSchema,
  AskJobKnowledgeResultSchema
} from '../../../core/jobSearch/rag/type';
/**
 * API: 岗位知识 RAG 与受控工具问答
 * Route: POST /api/core/jobSearch/ask
 * Method: POST
 * Description: 登录用户只能查询本人本团队的服务端岗位快照，经 FastGPT 原生工作流执行规划、检索和引用生成，返回证据及真实节点执行记录。
 * Tags: ['基础功能其他']
 */
export const AskJobKnowledgeBodySchema = AskJobKnowledgeInputSchema;
export type AskJobKnowledgeBody = z.infer<typeof AskJobKnowledgeBodySchema>;
export const AskJobKnowledgeResponseSchema = AskJobKnowledgeResultSchema;
export type AskJobKnowledgeResponse = z.infer<typeof AskJobKnowledgeResponseSchema>;
