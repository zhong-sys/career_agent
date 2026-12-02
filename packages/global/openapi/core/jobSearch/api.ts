import { JobSearchInputSchema, JobSearchResultSchema } from '../../../core/jobSearch/type';
import type { z } from 'zod';

/**
 * API: 本地模型规划、多来源岗位检索与整理
 * Route: POST /api/core/jobSearch/search
 * Method: POST
 * Description: 仅登录用户可用。模型规划同义检索词，来源适配器核实岗位事实，再由模型整理；不自动登录或投递。
 * Tags: ['基础功能其他']
 */
export const SearchJobsBodySchema = JobSearchInputSchema.meta({
  description: '多来源岗位查询、模型规划词复用与明确筛选条件；省略类型时保持旧实习查询行为'
});
export type SearchJobsBody = z.infer<typeof SearchJobsBodySchema>;
export const SearchJobsResponseSchema = JobSearchResultSchema.meta({
  description: '公开岗位查询结果'
});
export type SearchJobsResponse = z.infer<typeof SearchJobsResponseSchema>;
