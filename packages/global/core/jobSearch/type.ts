import { z } from 'zod';
import { BoolSchema, IntSchema } from '../../common/zod';
import { JobKnowledgeMetaSchema } from './rag/type';

export const JobFiltersSchema = z.object({
  minDailySalary: IntSchema.min(0)
    .max(10000)
    .optional()
    .meta({ description: '日薪区间下限，元/天', example: 150 }),
  minMonthlySalary: IntSchema.min(0)
    .max(200000)
    .optional()
    .meta({ description: '月薪区间下限，元/月；不换算日薪', example: 10000 }),
  education: z
    .enum(['any', 'college', 'bachelor', 'master', 'doctor'])
    .optional()
    .meta({ description: '用户最高学历，岗位要求不可高于此学历', example: 'bachelor' }),
  availableDaysPerWeek: IntSchema.min(1)
    .max(7)
    .optional()
    .meta({ description: '每周最多可到岗天数', example: 3 }),
  availableMonths: IntSchema.min(1)
    .max(36)
    .optional()
    .meta({ description: '最多可实习月数', example: 6 }),
  maxAgeDays: IntSchema.min(1)
    .max(365)
    .optional()
    .meta({ description: '岗位刷新距查询时间最多天数', example: 30 }),
  includeUnknown: BoolSchema.optional().meta({
    description: '是否保留缺少所选筛选字段的岗位，默认保留并提示核对',
    example: true
  })
});
export type JobFilters = z.infer<typeof JobFiltersSchema>;

export const JobQueryKeywordsSchema = z.array(z.string().trim().min(1).max(40)).min(1).max(4);
export const JobSearchPlanSchema = z.object({
  keywords: JobQueryKeywordsSchema,
  origin: z.enum(['model', 'rules', 'reused']),
  summary: z.string().max(300)
});
export type JobSearchPlan = z.infer<typeof JobSearchPlanSchema>;

export const JobSearchInputSchema = z.object({
  city: z.string().trim().min(2).max(30).meta({ description: '期望城市', example: '杭州' }),
  keyword: z.string().trim().min(1).max(60).meta({ description: '岗位方向', example: '前端开发' }),
  employmentType: z
    .enum(['internship', 'fulltime', 'all'])
    .optional()
    .meta({ description: '求职类型，默认实习', example: 'all' }),
  page: IntSchema.min(1)
    .max(20)
    .optional()
    .meta({ description: '公开来源查询页码，默认第1页', example: 1 }),
  pageSize: IntSchema.min(1).max(30).optional().meta({
    description: '每个来源本批最多核对详情数，默认20条；关键词拓展与多页发现后再切分批次',
    example: 20
  }),
  filters: JobFiltersSchema.optional().meta({ description: '明确的结构化筛选条件' }),
  searchKeywords: JobQueryKeywordsSchema.optional().meta({
    description: '后续详情批次复用上一批已返回的检索词；不能改变城市、岗位方向或筛选条件'
  })
});
export type JobSearchInput = z.infer<typeof JobSearchInputSchema>;

export const JobListingSchema = z.object({
  id: z.string().meta({ description: '来源岗位 ID', example: 'inn_example' }),
  source: z
    .enum(['shixiseng', 'tencent', 'boss', 'ncss'])
    .optional()
    .meta({ description: '真实岗位数据来源；旧结果缺失时为实习僧', example: 'tencent' }),
  employmentType: z
    .enum(['internship', 'fulltime', 'unknown'])
    .optional()
    .meta({ description: '岗位类型；旧结果缺失时为实习', example: 'fulltime' }),
  experience: z
    .string()
    .optional()
    .meta({ description: '工作经验要求原文', example: '三年以上工作经验' }),
  detailLevel: z
    .enum(['full', 'summary'])
    .optional()
    .meta({ description: '详情或仅当前列表摘要；旧结果为详情' }),
  title: z.string().meta({ description: '原文岗位名称', example: '前端开发实习生' }),
  company: z.string().meta({ description: '原文公司名；缺失时为空', example: '示例科技' }),
  city: z.string().meta({ description: '原文城市', example: '杭州' }),
  salary: z.string().meta({ description: '薪资原文；缺失时为空', example: '150-300/天' }),
  education: z.string().meta({ description: '学历原文', example: '本科' }),
  schedule: z.string().meta({ description: '实习出勤与时长原文', example: '5天／周，实习3个月' }),
  description: z.string().meta({ description: '职责与要求原文', example: '负责前端页面开发。' }),
  address: z.string().meta({ description: '工作地址原文', example: '杭州市西湖区' }),
  refreshedAt: z
    .string()
    .meta({ description: '来源页面刷新时间；未知时为空', example: '2026-11-18' }),
  deadline: z.string().meta({ description: '投递截止日期；未知时为空', example: '2026-12-31' }),
  url: z.url().meta({
    description: '原始岗位详情链接',
    example: 'https://www.shixiseng.com/intern/inn_example'
  }),
  reason: z.string().meta({
    description: '本地模型给出的条件匹配说明；非能力匹配结论',
    example: '城市符合，职责包含前端开发。'
  })
});
export type JobListing = z.infer<typeof JobListingSchema>;

export const JobSearchResultSchema = z.object({
  knowledge: JobKnowledgeMetaSchema.optional().meta({
    description: '服务端核实岗位的本批知识快照，供 RAG 问答使用'
  }),
  searchPlan: JobSearchPlanSchema.optional().meta({
    description: '本地模型检索规划及实际使用的检索词；模型失败时明确回退规则'
  }),
  jobs: z.array(JobListingSchema).meta({ description: '当前页面显示可投递且条件匹配的岗位' }),
  checkedAt: z.iso
    .datetime()
    .meta({ description: '本次实际查询时间', example: '2026-11-30T06:00:00.000Z' }),
  warnings: z.array(z.string()).meta({ description: '来源限制、排除岗位和模型失败说明' }),
  modelStatus: z
    .enum(['completed', 'partial', 'unavailable', 'not_needed'])
    .meta({ description: '本地模型整理状态', example: 'completed' }),
  page: IntSchema.min(1).optional().meta({ description: '本次查询页码', example: 1 }),
  hasMore: z
    .boolean()
    .optional()
    .meta({ description: '来源是否有后续页；不保证下一页有匹配结果', example: true }),
  scannedCount: IntSchema.min(0)
    .optional()
    .meta({ description: '本次实际读取的详情数', example: 10 }),
  filteredCount: IntSchema.min(0)
    .optional()
    .meta({ description: '被明确筛选条件排除的岗位数', example: 2 }),
  discoveredCount: IntSchema.min(0).optional().meta({
    description: '本次多关键词、多公开页去重后发现的候选数，不代表整个招聘市场',
    example: 40
  }),
  sources: z
    .array(
      z.object({
        source: z
          .enum(['shixiseng', 'tencent', 'boss', 'ncss'])
          .meta({ description: '来源标识', example: 'tencent' }),
        status: z
          .enum(['available', 'unavailable', 'not_connected', 'skipped'])
          .meta({ description: '本次来源状态', example: 'available' }),
        message: z
          .string()
          .meta({ description: '覆盖范围、未接入原因或读取失败说明', example: '腾讯官方全职岗位' })
      })
    )
    .optional()
    .meta({ description: '逐来源的实际检索能力和状态；未接入不代表已经查询该平台' })
});
export type JobSearchResult = z.infer<typeof JobSearchResultSchema>;

export const SavedJobStatusSchema = z.enum(['saved', 'applied', 'interview', 'offer', 'closed']);
export type SavedJobStatus = z.infer<typeof SavedJobStatusSchema>;
export const SavedJobSchema = z.object({
  job: JobListingSchema,
  status: SavedJobStatusSchema,
  notes: z.string().max(2000),
  savedAt: z.iso.datetime(),
  updatedAt: z.iso.datetime()
});
export type SavedJob = z.infer<typeof SavedJobSchema>;
