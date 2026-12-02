# 职途 · Career Agent

基于 [FastGPT](https://github.com/labring/FastGPT) 二次开发的个人求职助手。输入城市和岗位方向，检索公开岗位；保存岗位和简历后，通过 RAG 与工作流给出有原文依据的匹配分析、条件缺口和投递建议。

## 已实现的功能

- 多源搜索：实习僧、国家大学生就业服务平台、腾讯招聘的公开 HTML / JSON 适配，关键词拓展、并发采集、超时取消与去重，过滤过期、下线和验证页面。
- 求职管理：收藏、岗位对比、投递状态和备份导出。这部分记录保存在浏览器，按登录身份区分，不是跨设备同步服务。
- 岗位 RAG：中文分词 BM25、Embedding 召回、RRF 融合及模型重排；回答引用逐字校验，校验失败时降级为来源摘录。
- 私有知识库：复用 FastGPT 数据集、权限和索引能力，保存岗位；支持 PDF / DOCX 简历文本解析、人工确认和版本管理。
- 简历匹配：结合岗位与简历证据，输出符合程度、匹配分数、待核实条件和建议。分数由代码依据模型给出的结构化判断计算，不是录用概率。
- 独立网页：`/career` 首页与 `/career/workspace` 工作台，使用自己的导航，复用原有登录认证。高级知识库管理与工作流编辑仍使用 FastGPT 页面。

## Agent 与工作流如何体现

模型负责检索词规划和搜索、对比、澄清等受控工具选择，使用 JSON Schema 结构化输出，代码通过 Zod 校验参数与结果。岗位名称、公司、地点、薪资和链接来自采集数据，模型不能自行生成岗位事实。

知识问答和简历匹配接入 FastGPT 原生工作流执行。匹配图由开始、证据检索、结构化分析、引用校验、结束五个节点构成，可查看阶段执行记录。Redis 保存临时检索快照并设置 TTL，Lease 限制模型并发，HMAC 校验跨阶段状态。

这是带工具约束和工作流编排的 Agent 应用；尚未实现无人值守持续搜索或自动投递。

## 技术与实现边界

| 技术 | 本项目中的用途 |
| --- | --- |
| TypeScript、Next.js、React、Chakra UI | 网页、API 和求职交互 |
| Zod、JSON Schema | API 契约及模型结构化输出校验 |
| BM25、Embedding、RRF、本地 LLM | 混合检索、重排与有引用的分析 |
| FastGPT Workflow | 原生节点编排、执行与调试，新增求职业务节点 |
| Redis、Lease、HMAC | 检索快照、模型并发与工作流状态完整性 |
| MongoDB、PostgreSQL / pgvector | 复用平台持久化、数据集与向量索引，新增岗位元数据仓储 |
| Docker Compose | 本地数据库、缓存、对象存储和插件依赖运行 |
| Vitest、Playwright | 局部回归、浏览器验收与可复现检索评测 |

平台登录、数据集底座、向量存储、通用画布和调度器来自 FastGPT。本项目增加岗位来源适配器、求职页面、检索与引用校验逻辑、简历匹配业务和工作流节点。目前仍使用同一个 Next.js 应用与 FastGPT 后端，未拆成独立部署。

## 本地开发

### 1. 环境与安装

在仓库根目录执行，版本以根 `package.json` 为准：

- Node.js：`^22.23.4 || ^24.22.1 || ^26.12.1`。
- pnpm：`10.33.4`。
- Docker Desktop：本地开发依赖；Windows 使用 PowerShell。
- 本地 OpenAI 兼容服务：提供聊天与 Embedding 模型，模型名称使用服务实际暴露的 ID。

```powershell
node --version
pnpm --version
pnpm install --frozen-lockfile
```

该仓库保留 FastGPT 的 pnpm workspace 与锁文件，安装时会构建共享包。不要使用 `npm install` 替换依赖树。更多原平台命令见 [.agents/code/commands.md](./.agents/code/commands.md)。

### 2. 配置与基础依赖

已有环境应保留现有配置。首次启动时，从 `projects/app/.env.template` 复制为 `projects/app/.env.local`，填写本机实际连接信息；该文件由 Git 忽略。模板中的默认值仅作开发参考，不应当作公开部署凭据。

确认 Docker 引擎运行、端口空闲后，仅启动基础依赖：

```powershell
docker compose -f .\deploy\dev\docker-compose.cn.yml up -d --no-deps fastgpt-pg fastgpt-mongo fastgpt-redis fastgpt-rustfs fastgpt-aiproxy-pg fastgpt-aiproxy
docker compose -f .\deploy\dev\docker-compose.cn.yml ps
```

本机 Node 进程访问 `127.0.0.1`：PostgreSQL 5432、MongoDB 27017、Redis 6379、对象存储 9000（控制台 9001）、AI Proxy 3010。AI Proxy 自身的 PostgreSQL 使用容器内地址。容器访问其他容器时使用共享网络内的服务名，不能把 `127.0.0.1` 当作其他容器。

完整平台开发初始化还使用插件服务，宿主机端口为 `127.0.0.1:3004`。本地已配置的环境通过 `tmp/plugin.compose.local.yml` 覆盖配置单独启动插件；它包含本机凭据和网络配置，因此不上传。新环境需根据现有 Compose 模板中的 `fastgpt-plugin` 镜像、容器端口和环境变量，创建自己的 Git 忽略覆盖配置，使用与依赖互通的桥接网络。不要直接启动整套 Compose 服务来代替配置，也不要启动额外沙盒和卷管理服务。

插件覆盖配置存在时，命令如下；新机器上先完成上述本地配置：

```powershell
docker compose -f .\deploy\dev\docker-compose.cn.yml -f .\tmp\plugin.compose.local.yml up -d --no-deps fastgpt-plugin
docker compose -f .\deploy\dev\docker-compose.cn.yml -f .\tmp\plugin.compose.local.yml ps
```

在 `.env.local` 中按实际服务配置 `MONGODB_URI`、`REDIS_URL`、`PG_URL`、对象存储变量、`PLUGIN_BASE_URL`、`PLUGIN_TOKEN` 和 AI Proxy 变量；同一依赖两侧的凭据必须一致，不能从文档复制未经核对的密钥。

### 3. 本地模型

在 `.env.local` 中设置：

```dotenv
JOB_SEARCH_MODEL_BASE_URL=http://127.0.0.1:1235/v1
JOB_SEARCH_MODEL_NAME=your-local-chat-model-id
JOB_SEARCH_EMBEDDING_MODEL=your-local-embedding-model-id
JOB_SEARCH_EMBEDDING_PREFIX=nomic
```

端口和模型 ID 根据实际服务修改。`nomic` 前缀用于需要该格式的 Embedding 模型；其他模型按要求使用 `none`。本机初始化入口只接受本地模型地址。进入岗位知识库页面后，管理员可登记已配置的本地模型，再创建岗位库和私有简历库。等待平台索引完成后再做匹配。

搜索在模型不可用时可返回来源岗位；知识库问答、语义检索和匹配需要对应模型可用，不能用空结果冒充模型运行成功。

### 4. 启动网页

确认 3000 端口空闲：

```powershell
pnpm --dir projects/app dev --hostname 127.0.0.1 --port 3000
```

打开 <http://127.0.0.1:3000/career>，点击进入工作台并通过原账户体系登录。此命令包括 worker 构建。端口被占用时先核实进程，或选择其他空闲端口，不要结束其他项目。

### 5. 停止与重启

开发终端用 `Ctrl+C` 停止 Node 进程，重新执行启动命令恢复。只停止本项目依赖且保留数据：

```powershell
docker compose -f .\deploy\dev\docker-compose.cn.yml -f .\tmp\plugin.compose.local.yml stop fastgpt-plugin fastgpt-aiproxy fastgpt-aiproxy-pg fastgpt-rustfs fastgpt-redis fastgpt-mongo fastgpt-pg
docker compose -f .\deploy\dev\docker-compose.cn.yml -f .\tmp\plugin.compose.local.yml up -d --no-deps fastgpt-pg fastgpt-mongo fastgpt-redis fastgpt-rustfs fastgpt-aiproxy-pg fastgpt-aiproxy fastgpt-plugin
```

上述命令仅适用于对应本地覆盖配置已存在的环境。不要删除卷或持久化目录。

## 代码导航

| 目录 | 内容 |
| --- | --- |
| `projects/app/src/pages/career/` | 产品首页与工作台入口 |
| `projects/app/src/pageComponents/jobSearch/` | 搜索、收藏、问答、知识库与简历匹配 UI |
| `projects/app/src/pages/api/core/jobSearch/` | 鉴权、入参校验与业务 API |
| `projects/app/src/service/core/jobSearch/` | 来源聚合、模型规划与权限编排 |
| `packages/service/core/jobSearch/` | 采集、RAG、匹配与证据校验 |
| `packages/global/core/jobSearch/` | 共享 Schema 与工作流定义 |
| `packages/global/openapi/core/jobSearch/` | OpenAPI 合约 |
| `packages/dal/db/repos/jobLibrary/` | 岗位库元数据仓储 |
| `packages/service/core/workflow/dispatch/tools/job*.ts` | 求职工作流节点执行器 |

## 验证与评测

按需运行项目相关测试，不需要为修改文档运行整仓测试：

```powershell
pnpm test packages/global/test/core/jobSearch packages/service/test/core/jobSearch projects/app/test/service/core/jobSearch projects/app/test/web/jobSearch
pnpm --dir projects/app typecheck
pnpm --dir projects/app exec tsx --env-file=.env.local scripts/evaluate-job-rag.ts
```

评测脚本使用合成固定语料，对比 BM25、向量与融合召回；结果不能代表全网岗位覆盖率或真实招聘准确率。测试默认使用临时 Mongo 副本集；需要复用时仅设置专用测试库的 `FASTGPT_TEST_MONGODB_URI`，不要连接业务数据。

已有浏览器验收覆盖独立首页进入工作台、简历确认与匹配展示、退出登录、桌面和手机尺寸滚动。这类界面验收使用模拟身份及部分业务接口；HTTP 200 只说明页面可访问，不能当作登录或真实模型调用成功。

## 当前限制

- BOSS 直聘未接入，没有后台打开登录网页代替搜索，也不绕过验证。
- 来源限流、验证、页面变化及不同城市实际岗位数量会影响结果，不保证完整覆盖或固定数量。
- 简历仅提取可解析文本；扫描件、图片或复杂排版可能需要人工整理。
- 不自动投递，不配置付费模型，也不将匹配分视为招聘结论。
- 此仓库不包含本机账号、数据库、真实简历、模型权重、运行日志或浏览器会话。

## 来源与许可证

基线：FastGPT `deaadfa`。原始项目说明继续保留在根 README 下方，原 [LICENSE](./LICENSE) 及版权说明保持不变。本项目沿用仓库的 FastGPT Open Source License（含 Apache 2.0 附加条件），不将整个仓库标记为从零开发或另行改成其他许可证。
