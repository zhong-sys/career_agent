import type { JobListing } from '@fastgpt/global/core/jobSearch/type';

/** 合成语料只用于离线检索评测，example.com 链接不代表真实招聘岗位。 */
export const jobRagEvaluationJobs: JobListing[] = [
  {
    id: 'eval_rag',
    title: '知识检索研发工程师',
    description:
      '使用 Python 构建 RAG 检索增强生成，负责文档分块、Embedding 向量召回、BM25 混合搜索与原文证据引用。维护知识问答评测集。'
  },
  {
    id: 'eval_java',
    title: 'Java 企业智能体工程师',
    description:
      '使用 Java、Spring Boot、LangChain4j 构建企业 Agent，负责 JVM 服务、事务接口与后端业务系统集成。'
  },
  {
    id: 'eval_mcp',
    title: 'MCP 工具协议工程师',
    description:
      '负责 MCP Server 工具协议集成、Function Calling 函数调用、JSON Schema 参数校验，连接外部业务工具并控制工具权限。'
  },
  {
    id: 'eval_inference',
    title: '大模型推理优化工程师',
    description:
      '负责 llama.cpp 模型推理、GGUF 量化、GPU 显存优化、KV Cache 调优、吞吐与首字延迟评测。'
  },
  {
    id: 'eval_data',
    title: '数据分析智能体工程师',
    description:
      '使用 SQL、Pandas 分析销售报表，构建自然语言查询数据库与自动统计图表，负责数据清洗、指标计算和分析报告。'
  },
  {
    id: 'eval_ui',
    title: 'Agent 前端交互工程师',
    description:
      '使用 React、TypeScript、SSE 构建流式聊天界面，负责浏览器无障碍交互、组件状态与消息事件展示。'
  }
].map((job, index) => ({
  ...job,
  company: `离线评测合成企业${index + 1}`,
  city: '苏州',
  salary: '',
  education: '本科',
  schedule: '',
  address: '苏州',
  refreshedAt: '2026-11-30',
  deadline: '',
  url: `https://example.com/evaluation/jobs/${job.id}`,
  reason: '',
  employmentType: 'fulltime' as const
}));

const questionGroups: [string, string[]][] = [
  [
    'eval_rag',
    [
      '谁负责 RAG 和向量召回？',
      'Python 文档分块与引用溯源',
      '检索增强生成与原文证据',
      'BM25 混合搜索的开发工作',
      '知识问答评测集由哪个岗位维护？'
    ]
  ],
  [
    'eval_java',
    [
      'Java Spring Boot 后端开发',
      'LangChain4j 企业智能体岗位',
      'JVM 服务和事务接口集成',
      '企业后端业务系统用 Java 的职位',
      '使用 Spring Boot 构建 Agent'
    ]
  ],
  [
    'eval_mcp',
    [
      'MCP Server 工具协议集成',
      'Function Calling 和函数参数校验',
      'JSON Schema 工具权限控制',
      '连接外部工具的协议服务',
      '智能体如何规范调用函数？'
    ]
  ],
  [
    'eval_inference',
    [
      'llama.cpp 与 GGUF 量化',
      'GPU 显存和 KV Cache 优化',
      '模型首字延迟和吞吐调优',
      '负责大模型推理性能的岗位',
      '降低模型部署时的显存开销'
    ]
  ],
  [
    'eval_data',
    [
      'SQL 与 Pandas 报表分析',
      '自然语言查询数据库与统计图表',
      '销售数据清洗和指标计算',
      '哪个岗位需要做分析报告？',
      '用表格数据自动画统计图'
    ]
  ],
  [
    'eval_ui',
    [
      'React TypeScript 流式聊天界面',
      'SSE 消息事件展示',
      '浏览器无障碍交互和组件状态',
      '前端聊天页面开发岗位',
      '负责用户界面与流式响应展示'
    ]
  ]
];
export const jobRagEvaluationCases = questionGroups.flatMap(([expectedJobId, questions]) =>
  questions.map((question) => ({ question, expectedJobId }))
);
