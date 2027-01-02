# AskData — CRM 智能数据分析与自动化洞察平台

**AskData** 是面向 CRM 数据与报告团队建设的 **AI 数据智能体 Web 工作台**。旨在打破“提需求 → 写 SQL → 出图表 → 做解读”的串行链路，实现 **分层受控的自助查数（ChatBI）** 与 **自动化归因洞察报告**。

## 已确认核心约束

| 维度 | 当前基线 | 未来演进 |
| :--- | :--- | :--- |
| **底层数据引擎** | **SQL Server 2022 (`tsql`) + MySQL 8.0 (`mysql`)** | **Databricks**（Unity Catalog，`SQLGlot` 零改写切换） |
| **大模型接入** | **DeepSeek**（OpenAI-Compatible 公网，强制零明细行出域） | **OpenAI** / **内网私有化部署**（改环境变量即切换） |
| **前端交互形态** | **纯 Web 工作台**（Next.js + ECharts + Ant Design X） | 按需远期扩展非 Web 端 |
| **用户分层与指标开放** | **数据分析师**（全量指标 + 全量 SQL + 逐个开放）；**管理层 / 执行层**（仅已开放指标，**严禁可见底层 SQL**） | 结合企业 SSO 与完整审批审计流 |
| **设计研发流程** | **Phase 0 先完成 Figma 原型图评审** → 再进入编码 | 全程所有文档与代码自动同步至 GitHub |

## 需求完成情况总览（已完成 vs 待完成）

> 基于当前最新代码（`v0.25.0`：`apps/web` 共 **23 个页面**、**37 个 API Route**、**30 个核心业务模块**、**26 个 Vitest 测试文件 / 194 条用例**；`apps/api` 共 **4 个核心模块**、**3 个 pytest 测试文件 / 12 条用例**）逐项核对整理。

### 一、已完成的需求

| 模块域 | 已实现能力 | 核心代码位置 |
| :--- | :--- | :--- |
| **数据接入与连接器** | 支持 **SQL Server 2022 (`mssql`)** 与 **MySQL 8.0 (`mysql2`)** 服务端只读直连（连接测试、实时表/视图清单发现、只读查询、超时/行数保护）；26 种数据源目录与 3 步添加向导（含 Schema 筛选、关键字搜表与全选筛选）；连接密码服务端隔离（`connectionStore.ts` + `ASKDATA_SECRET` AES-256-GCM 加密落盘）；采集表管理（登记、统计与同步）。 | [dbConnector.ts](apps/web/src/lib/dbConnector.ts), [connectionStore.ts](apps/web/src/lib/connectionStore.ts), [connectorCatalog.ts](apps/web/src/lib/connectorCatalog.ts), [/api/connections](apps/web/src/app/api/connections/route.ts), [/api/connectors/*](apps/web/src/app/api/connectors/query/route.ts), [/api/collections](apps/web/src/app/api/collections/route.ts) |
| **表结构、血缘、画像与语义治理** | SQL Server（主键、`MS_Description` 表/列注释、外键、`sys.views` + `sys.sql_modules` 视图血缘解析）与 MySQL（列/表注释、外键）元数据同步与可视化血缘图；≤100 行只读数据画像采样；三层备注优先级（`人工 > 库注释 > AI`，≤255 字）与无损单表重同步；6 组 `ASKTABLE_SEMANTIC_TYPES` 语义类型编辑、6 档脱敏（含银行卡号）、字段隐藏、AI Value Index（≤10 字段/库、≤50,000 去重值）与被智能体引用时安全删库拦截（409）。 | [LineageGraph.tsx](apps/web/src/components/LineageGraph.tsx), [semanticStore.ts](apps/web/src/lib/semanticStore.ts), [workbenchStore.ts](apps/web/src/lib/workbenchStore.ts), [/api/datasources/profile](apps/web/src/app/api/datasources/profile/route.ts), [/api/indexes](apps/web/src/app/api/indexes/route.ts), [/settings/datasources/[id]](apps/web/src/app/settings/datasources/%5Bid%5D/page.tsx) |
| **Excel / CSV 文件数据源与真查数** | 支持 `.xlsx` / `.xls` 多工作表与 `.csv` / `.tsv` 上传（≤20MB、≤20 Sheet、≤50 列、≤20,000 行截断），自动类型推断、PII 脱敏、元数据生成、内置双工作表 `.xlsx` 一键示例；内存只读 SQL 引擎（`fileQuery.ts`）与 `/api/ask` 文件数据集真查数（隐藏列拦截、聚合/明细查询、动态图表与非分析师 SQL 剥离）。 | [fileImport.ts](apps/web/src/lib/fileImport.ts), [fileQuery.ts](apps/web/src/lib/fileQuery.ts), [/api/files](apps/web/src/app/api/files/route.ts), [/api/files/query](apps/web/src/app/api/files/query/route.ts), [Modals.tsx](apps/web/src/components/Modals.tsx) |
| **语义指标层与逐指标开放** | GitOps 声明式 YAML 语义层（4 张 CRM 主题宽表 `opp_funnel` / `lead_conversion` / `customer_lifecycle` / `sales_activity` + `glossary.yaml` 同义词词典），支持 YAML 同步/导出；草稿 → 验证 → 发布状态机；数据分析师向管理层/执行层逐个开放指标开关，服务端权威裁决（不信任客户端 `metricOpen`）。 | [semantic_models/crm](semantic_models/crm), [semanticLayer.ts](apps/web/src/lib/semanticLayer.ts), [/api/semantic/sync](apps/web/src/app/api/semantic/sync/route.ts), [/settings/metrics](apps/web/src/app/settings/metrics/page.tsx) |
| **NL2SQL、多轮问数与模型动态路由** | 真实只读 SQL 问数链路（`liveAsk.ts` + `nl2sql.ts`）：注入表/列备注、训练集 few-shot 召回、Value Index 提示、报错回传修正重试与 **单对话多轮上下文记忆（最近 6 轮）**；LLM 客户端支持 **OpenAI-Compatible (`/chat/completions`) 与 Anthropic (`/messages`) 双协议**、指数退避 429/5xx 重试（`llmClient.ts`）；默认模型组持久化与 `fast`/`omni`/`agent` 槽位动态路由（`resolveActiveModelSlot`）、真实 HTTP 远程端点探活（`liveProbeModelGateway`）；SQL 静态性能分析与 `DynamicDataChart`（5 类图表）。 | [liveAsk.ts](apps/web/src/lib/liveAsk.ts), [nl2sql.ts](apps/web/src/lib/nl2sql.ts), [llmClient.ts](apps/web/src/lib/llmClient.ts), [modelGateway.ts](apps/web/src/lib/modelGateway.ts), [/api/models/probe](apps/web/src/app/api/models/probe/route.ts), [Charts.tsx](apps/web/src/components/Charts.tsx), [/api/ask](apps/web/src/app/api/ask/route.ts), [/chat/[id]](apps/web/src/app/chat/%5Bid%5D/page.tsx) |
| **四级零信任安全网关与实时审计** | 只读防注入（去注释、禁多语句/DDL/DML/系统表、`SELECT *`、递归子查询表白名单）、敏感列拒绝、括号防 `OR` 绕过 RLS 注入、T-SQL/MySQL/Databricks 三方言转译、PII 掩码与非分析师 DTO 递归剥离 SQL；访问口令保护 + HMAC 签名会话 Cookie（`/login` + `proxy.ts`）；服务端成员登记表、角色变量缺失硬拦截与成员访问令牌权威绑定；**`/api/ask` 服务端自动滚动写入审计日志（`appendAuditLog`，上限 500 条）**。 | [securityGateway.ts](apps/web/src/lib/securityGateway.ts), [auth.ts](apps/web/src/lib/auth.ts), [memberStore.ts](apps/web/src/lib/memberStore.ts), [memberToken.ts](apps/web/src/lib/memberToken.ts), [proxy.ts](apps/web/src/proxy.ts), [apps/api/askdata_api/security_gateway.py](apps/api/askdata_api/security_gateway.py) |
| **FastAPI / Python 隔离沙箱与分析画卷** | Web 侧 `/api/analytics/run` 与 `/api/sandbox/execute` 通过 `pythonSandboxClient.ts` 对接独立 FastAPI 服务（`ASKDATA_API_URL`），未配置时优雅回退本地确定性引擎并显式标注 `engine`；FastAPI 支持基于真实 SQL 返回行的 Shapley 归因、漏斗瓶颈与 OLS 预测；新增 AST 静态拦截 + `python3 -I` 子进程隔离沙箱，`/canvas` 检查器支持「运行 Python 沙箱」并回显结果行与执行日志。 | [pythonSandboxClient.ts](apps/web/src/lib/pythonSandboxClient.ts), [/api/analytics/run](apps/web/src/app/api/analytics/run/route.ts), [/api/sandbox/execute](apps/web/src/app/api/sandbox/execute/route.ts), [/canvas](apps/web/src/app/canvas/page.tsx), [apps/api/askdata_api/analytics.py](apps/api/askdata_api/analytics.py), [apps/api/askdata_api/main.py](apps/api/askdata_api/main.py) |
| **智能体、技能、看板与报告分享** | 智能体 6 大页签（配置/共享范围、业务文档标题+关键词自动保存、指标权限、16 项红队评测、审计日志搜索与防公式注入导出、用户反馈溯源/收入训练集/3 项改进快捷入口）；11 套 AskTable 结构化官方技能模板、`scope`（对话/看板）隔离、从对话/看板脱敏提炼技能、挂载智能体门禁对话打磨；确定性 Shapley 归因/漏斗/OLS 预测算子与 Markdown/HTML 经营报告导出；免登录只读公开分享页 `/share/[id]` 与 AI Search `<iframe>` 嵌入代码。 | [skillEngine.ts](apps/web/src/lib/skillEngine.ts), [analyticsEngine.ts](apps/web/src/lib/analyticsEngine.ts), [evalRunner.ts](apps/web/src/lib/evalRunner.ts), [reportExporter.ts](apps/web/src/lib/reportExporter.ts), [auditAndGolden.ts](apps/web/src/lib/auditAndGolden.ts), [/api/skills/assist](apps/web/src/app/api/skills/assist/route.ts), [/api/share](apps/web/src/app/api/share/route.ts), [/share/[id]](apps/web/src/app/share/%5Bid%5D/page.tsx) |
| **双模持久化（JSON + 关系库驱动）、迁移与 CI/CD** | 默认服务端原子 JSON 持久化（`.askdata/`）；同时提供 **SQL Server / MySQL / PostgreSQL 关系数据库元数据持久化驱动**（`metaDbDriver.ts`，复用 `buildMetaSchemaDdl` 五表 DDL、参数化 `MERGE` / `ON DUPLICATE KEY` / `ON CONFLICT` 幂等写入及 `/api/workbench/db` `init_schema`/`push`/`pull`）；项目配置导出/导入；Docker / `docker-compose` / `systemd`（默认端口 `8086`）；GitHub Actions CI + GitHub Pages 自动部署。 | [metaDbDriver.ts](apps/web/src/lib/metaDbDriver.ts), [/api/workbench/db](apps/web/src/app/api/workbench/db/route.ts), [persistence.ts](apps/web/src/lib/persistence.ts), [projectExport.ts](apps/web/src/lib/projectExport.ts), [Dockerfile](Dockerfile), [docker-compose.yml](docker-compose.yml), [scripts/start-prod.sh](scripts/start-prod.sh), [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml) |

### 二、待完成的需求（按推荐优先级）

| 优先级 | 需求项 | 当前代码现状与缺口 | 目标方案 |
| :--- | :--- | :--- | :--- |
| **P0** | **Databricks SQL 真实连接器与更多数据库驱动** | Databricks 仅完成三方言转译、Unity Catalog 命名空间干跑探活与示例表占位；目录中 PostgreSQL / ClickHouse / Doris / StarRocks / Oracle / 达梦等 20+ 数据源标记为 `supported: false`（规划预留）。 | 接入 `@databricks/sql`（HTTP/Thrift）完成实时表发现、画像与只读查询，并按需扩展 PostgreSQL / ClickHouse / Doris 驱动。 |
| **P0** | **真实 CRM SQL Server / MySQL 生产库端到端联调** | 已具备真实 `mssql`/`mysql2` 驱动与关系库元数据持久化驱动（含 `pg` 可选动态导入）及单测，尚未在企业真实百万行 CRM 宽表环境中压测大表画像与 RLS 性能。 | 接入企业只读副本实库验证，补齐慢查询限流、连接池复用与异常降级策略。 |
| **P1** | **自动化定时任务真实调度与消息渠道推送** | `/automations` 与 `automationRunner.ts` 目前仅支持手工触发试运行（Dry-run），停滞商机阈值（18 vs 15）为内置示例值，无后台 Cron 调度与外部消息推送。 | 接入定时任务调度器（Cron / 队列），按执行者 RLS 定期执行真实查询并推送至企业微信 / 飞书 / 钉钉 / 邮件。 |
| **P1** | **模型组加密 API Key 托管** | 已完成 OpenAI / Anthropic 双协议、`fast`/`omni`/`agent` 槽位动态路由与真实 HTTP 端点探活；各模型组独立加密 API Key 托管（目前读取全局环境变量 `LLM_API_KEY`）待补齐。 | 在模型组配置中支持每组独立 API Key 经 `ASKDATA_SECRET` AES-256-GCM 加密落盘并按槽位透传。 |
| **P1** | **画卷 DAG 多节点拓扑串联执行** | 已完成单节点 Python 沙箱真实运行与单对话多轮上下文记忆；`/canvas` 尚未实现多节点按上游→下游 DAG 依赖顺序一键批量串联执行。 | 在 `/canvas` 实现拓扑排序执行器（上游 SQL → 下游 Python → 图表自动刷新）。 |
| **P1** | **向量语义检索（Embedding）与 Saved Tables 版本快照** | 已完成 `/api/ask` 服务端实时审计日志落库（`appendAuditLog`）；界面中「重建 Embedding」仍为交互提示，文档/训练集召回基于关键词匹配，且 Saved Tables 版本快照尚待自动落盘。 | 引入向量检索（pgvector / 本地向量索引）提升长文档与复杂同义词召回；补齐 Saved Tables 自动版本快照。 |
| **P2** | **企业 SSO / OIDC 单点登录与指标审批流** | 当前为访问口令 + 成员访问令牌体系，适合中小团队或内网部署；尚未对接企业微信/飞书/OIDC/LDAP 登录，且「申请开放指标」按钮为通知提示，未落库审批单。 | 接入 OIDC/OAuth2 SSO、组织架构自动同步，以及指标开放/角色变量变更的申请-审批闭环。 |
| **P2** | **IM 机器人与第三方 Agent 生态插件（Plug & Play）** | 当前已提供公开只读页 `/share/[id]` 与 `<iframe>` 嵌入代码，但尚未提供飞书/企微/钉钉对话机器人回调及 Dify / FastGPT / Coze / MCP Tool 标准插件接口。 | 封装标准 REST / OpenAPI / MCP Server 查数插件与 IM Bot 适配器。 |
| **P2** | **文件 SQL 引擎扩展与生产可观测性** | `fileQuery.ts` 内存引擎仅支持单表基础 SQL（不支持多 Sheet `JOIN`、`DISTINCT`、子查询、日期函数）；缺少 Prometheus 指标、LLM Token 成本统计与查询速率限制。 | 引入 DuckDB/SQLite 内存引擎处理复杂多表文件查询，补充 Token 计量、慢查询监控与 API 限流。 |

## 文档导航

1. **[需求与标杆选型分析报告](./docs/01-analysis-report.md)**：痛点诊断、AskTable 拆解、2026 主流开源横向对比与已确认边界约束。
2. **[技术架构设计说明书](./docs/02-technical-architecture.md)**：SQL Server/MySQL→Databricks 多方言 `SQLGlot` 安全网关、三层角色与逐指标发布模型（SQL 物理剥离）、OpenAI-Compatible 公网/内网网关、本地 Python 沙箱。
3. **[实现路线图与落地治理方案](./docs/03-implementation-roadmap.md)**：Phase 0 Figma 原型 → Phase 1 Web MVP → Phase 2 治理与自动报告 → Phase 3 Databricks & 内网私有化。
4. **[Figma 原型设计规范与交互蓝图](./docs/04-ui-prototype-spec.md)**：Design System 与 5 大核心 Frame（业务问数台、分析师 SQL 调试台、归因报告中心、指标逐个开放授权中心、数据源与模型网关）详细线框。
5. **[可交互 HTML 高保真原型](./docs/prototype/index.html)**：支持角色切换、指标逐个开关实时联动、SQL 三方言预览与归因瀑布图/漏斗图/趋势预测预览。

## Web 工作台源码 (`apps/web`)

已基于 Next.js 16（App Router + TypeScript + Vanilla CSS）完成 **22 个页面**、**34 个 API Route**、**28 个核心业务模块** 以及 **21 个 Vitest 单元测试文件（176 条用例）**（**默认端口 `8086`**）：

- **工作台与公开页面**：`/`（欢迎使用与智能体问数）、`/chat/[id]`（对话问数、动态图表、澄清续问与 `/results` 工具栏）、`/agents` 与 `/agents/[id]`（6 个完整页签，含共享范围、文档关键词、红队评测、审计检索与反馈闭环）、`/dashboard`（看板 Copilot 与全部数据表）、`/canvas`（分析师 3 列 DAG 分析画卷）、`/skills`（11 项官方模板、范围隔离与对话打磨）、`/automations`（定时任务与异动监控）、`/login`（访问口令/成员令牌登录）、`/share/[id]`（免登录只读公开分享与 `<iframe>` 嵌入）。
- **治理与设置页面**：`/settings/datasources`、`/settings/datasources/new`（26 种数据源 3 步向导与表筛选）与 `/settings/datasources/[id]`（字段语义/6 组类型/血缘图/画像/Value Index/无损重同步/安全删除）、`/settings/collections`（采集表）、`/settings/connections`（SQL Server/MySQL 与文件数据集查询台）、`/settings/metrics` 与 `/settings/metrics/[id]`（三方言 SQL、逐个开放开关与 GitOps YAML 同步/导出）、`/settings/models`（DeepSeek / OpenAI / 内网 vLLM 路由）、`/settings/members`（角色变量与成员访问令牌）、`/settings/roles`、`/settings/policies` 与 `/settings/policies/[id]`（括号防 `OR` 绕过 RLS 预览）。
- **核心引擎 (`apps/web/src/lib/` 共 28 个模块)**：涵盖 `securityGateway.ts`、`dbConnector.ts`、`connectionStore.ts`、`connectorCatalog.ts`、`fileImport.ts`、`fileQuery.ts`、`liveAsk.ts`、`nl2sql.ts`、`llmClient.ts`、`semanticLayer.ts`、`semanticStore.ts`、`workbenchStore.ts`、`persistence.ts`、`skillEngine.ts`、`sqlPerformance.ts`、`analyticsEngine.ts`、`evalRunner.ts`、`reportExporter.ts`、`projectExport.ts`、`auth.ts`、`memberStore.ts`、`memberToken.ts`、`modelGateway.ts`、`datasourceAdapter.ts`、`auditAndGolden.ts`、`automationRunner.ts`、`metricResults.ts`、`navigation.ts`。
- **服务端接口 (`apps/web/src/app/api/` 共 34 个 Route)**：涵盖问数与 SQL（`/api/ask`、`/api/sql/generate`、`/api/sql/performance`、`/api/transpile`）、数据连接与元数据（`/api/connections`、`/api/connectors/test|tables|schema|query`、`/api/datasources/probe|profile`、`/api/collections`、`/api/workbench`）、文件数据集（`/api/files`、`/api/files/query`）、语义/训练/索引（`/api/semantic/sync`、`/api/training`、`/api/indexes`、`/api/golden/save`）、分析/技能/报告/分享（`/api/analytics/run`、`/api/skills/assist`、`/api/reports/export`、`/api/share`、`/api/eval/run`、`/api/automations/run`、`/api/audit/export`、`/api/models/probe`）、身份认证与迁移（`/api/auth/login|logout|status`、`/api/members`、`/api/members/token`、`/api/project/export|import`）。

### 生产部署（Web 工作台）

> 本机预览已切换为 **systemd 用户服务 + standalone 生产模式 + 访问口令**：`https://crm.51wudi.com/` 未登录会跳转 `/login`，口令与加密密钥保存在 `~/.config/askdata/web.env`（600 权限）。



GitHub Pages 只托管静态原型；完整 Web 工作台（SQL Server / MySQL 只读直连、文件上传、NL2SQL 与真实问数）需以 Node 服务运行：

```bash
# 1) 本地一键启动（默认 8086，自动构建并发布 standalone 静态资源）
scripts/start-prod.sh --build

# 2) Docker / docker-compose
docker compose up -d --build
```

- **访问口令**：设置 `ASKDATA_ACCESS_PASSWORD` 后所有页面与 API 需登录（`/login`）；不设置则保持开放。会话 Cookie 为 HMAC 签名令牌（7 天，`httpOnly`，HTTPS 下 `Secure`）。
- **状态持久化**：默认写入 `<cwd>/.askdata`（可用 `ASKDATA_DATA_DIR` 改目录，`ASKDATA_PERSIST=off` 关闭）；配置 `ASKDATA_SECRET` 后连接密码以 AES-256-GCM 加密落盘。
- **systemd**：仓库提供 [deploy/askdata-web.service](deploy/askdata-web.service) 与 [deploy/askdata-web.env.example](deploy/askdata-web.env.example)；本机可用 [deploy/install-user-service.sh](deploy/install-user-service.sh) 一键安装为用户服务（自动生成 `~/.config/askdata/web.env`（600）并写入 standalone 启动单元，支持 `--password` / `--secret` / `--no-auth`）。
- **反向代理**：需保留 `Host`、透传 WebSocket（`Upgrade`）并设置 `X-Forwarded-Proto: https`，登录 Cookie 会自动标记 `Secure`。

## 本地运行与单元测试规范

> **工程门禁**：所有新增功能必须补充对应单元测试；每次代码改动提交前必须通过 `pnpm test`、`pnpm run lint` 与 `pnpm run build`。

```bash
cp .env.example apps/web/.env.local   # 默认 PORT=8086，可选配置 DeepSeek / OpenAI 兼容环境变量
cd apps/web
pnpm install
pnpm dev                              # 启动开发服务器（默认端口 8086: http://localhost:8086）
pnpm test                             # 运行 Vitest 单元测试（每次改动必跑）
pnpm run lint                         # ESLint 检查
pnpm run build                        # 生产构建校验
pnpm start                            # 生产模式启动（默认端口 8086）
```

## 功能实现记录（Feature Changelog）

### v0.25.0 — 项目设置页（通用、项目发现、加入申请、成员、邀请链接与危险操作）
- **服务端项目设置持久化与接口**（[workbenchStore.ts](apps/web/src/lib/workbenchStore.ts)、[/api/project/settings](apps/web/src/app/api/project/settings/route.ts)）：新增 `ProjectSettings` / `ProjectJoinRequest` / `ProjectInviteLink` 类型及原子落盘支持；`GET/PATCH/POST /api/project/settings` 支持项目名称修改、允许组织发现开关、邀请链接创建/撤销、加入申请审批以及须精确输入项目名称二次确认的 `delete_project`（重置工作台数据）。
- **项目设置页面与导航入口**（[/settings/project](apps/web/src/app/settings/project/page.tsx)、[AppShell.tsx](apps/web/src/components/AppShell.tsx)、[navigation.ts](apps/web/src/lib/navigation.ts)）：对齐 AskTable 截图实现 6 大区块：**通用**（项目名称与默认模型组合）、**项目发现**、**加入申请**、**项目成员**（检索与跳转添加成员）、**邀请加入项目**（创建弹窗/复制/撤销）及 **危险操作**（红框「删除项目」+ 名称校验确认弹窗）；设置侧栏顶部与主侧栏齿轮图标均直达 `/settings/project`。
- **单元测试**：新增 `apps/web/src/__tests__/v25ProjectSettings.test.ts`（3 条用例覆盖设置持久化、邀请链接生命周期、删除名称校验与面包屑导航；全仓共 **26 个 Vitest 文件 / 194 条用例**）。

### v0.24.0 — 技能与数据智能体删除功能（含二次确认弹窗与服务端自动解绑）
- **服务端删除接口与级联解绑**（[workbenchStore.ts](apps/web/src/lib/workbenchStore.ts)、[/api/workbench](apps/web/src/app/api/workbench/route.ts)）：新增 `deleteSkillById()`（删除技能并自动从所有已挂载的智能体 `skills` 列表中解除挂载）与 `deleteAgentById()`；`POST /api/workbench` 扩展 `action: 'delete_skill'` 与 `action: 'delete_agent'`（含 400/404 校验与原子落盘）。
- **前端删除与二次确认弹窗**（[AskDataContext.tsx](apps/web/src/context/AskDataContext.tsx)、[/skills](apps/web/src/app/skills/page.tsx)、[/agents](apps/web/src/app/agents/page.tsx)、[/agents/[id]](apps/web/src/app/agents/%5Bid%5D/page.tsx)、[globals.css](apps/web/src/app/globals.css)）：新增 `deleteSkill()` / `deleteAgent()` 与 `.btn-danger` 危险按钮样式；技能编辑页新增「删除技能」按钮与确认弹窗（若已被智能体挂载则高亮提示将自动解绑）；智能体列表卡片与详情页头部新增删除按钮与确认弹窗（详情页确认删除后自动返回 `/agents`）。
- **单元测试**：新增 `apps/web/src/__tests__/v24DeleteSkillAndAgent.test.ts`（3 条用例覆盖自动解绑、删除校验与 API 状态码；全仓共 **25 个 Vitest 文件 / 191 条用例**）。

### v0.23.0 — 7 项核心技能默认提示词升级与智能体配置页对齐 AskTable
- **默认技能配置文件更新**（[skillEngine.ts](apps/web/src/lib/skillEngine.ts)、[seed.ts](apps/web/src/data/seed.ts)）：将用户提供的 7 项专家提示词（**归因分析、预测趋势、周期分析、异常检测、对比分析、下钻指标、编排报告**，自动去重重复粘贴的「预测趋势」）同步写入 `OFFICIAL_11_SKILL_TEMPLATES` 与 `INITIAL_STATE.skills` 默认配置，保证工作台、API 与模板弹窗一致。
- **智能体配置页对齐 AskTable 截图**（[AskDataContext.tsx](apps/web/src/context/AskDataContext.tsx)、[/agents/[id]](apps/web/src/app/agents/%5Bid%5D/page.tsx)）：新增 `unbindSkillFromAgent()` 支持直接点击垃圾桶图标卸载已挂载技能；配置页「数据源」补充虚线空状态框（`暂未添加数据源`）；「能力配置」对齐为 `Python 解释器 / 图表可视化 / 用户澄清 / 零客户明细行出域保护`；「技能」区新增「从模板添加 / + 添加」双按钮与图标+描述+删除行卡片；「偏好」区补齐 `领域知识` 与 `分析偏好` 1024 字上限及实时字数计数。
- **单元测试**：新增 `apps/web/src/__tests__/v23SkillsPromptsAndAgentConfig.test.ts`（2 条用例校验 7 项默认提示词一致性与无重复 ID；全仓共 **24 个 Vitest 文件 / 188 条用例**）。

### v0.22.0 — 关系数据库元数据持久化驱动（SQL Server / MySQL / PostgreSQL）与 FastAPI / Python 隔离沙箱打通
- **关系数据库元数据持久化驱动（P0）**（[metaDbDriver.ts](apps/web/src/lib/metaDbDriver.ts)、[workbenchStore.ts](apps/web/src/lib/workbenchStore.ts)、[/api/workbench/db](apps/web/src/app/api/workbench/db/route.ts)）：扩展 `buildMetaSchemaDdl()` 支持 PostgreSQL 5 表 DDL；新增 `RelationalMetaDbAdapter` 与 `createLiveMetaDbAdapter()`，支持通过 `ASKDATA_META_DB_ENGINE`（`json` / `mssql` / `mysql` / `postgres`）切换存储后端，参数化实现 SQL Server `MERGE`、MySQL `ON DUPLICATE KEY UPDATE` 与 PostgreSQL `ON CONFLICT DO UPDATE` 幂等读写；`pg` 采用运行时可选动态导入避免无需求时增加包体积；新增 `GET/POST /api/workbench/db` 提供三方言 DDL 预览、`init_schema`、`push` 与 `pull`。
- **FastAPI / Python 隔离沙箱打通（P1）**（[analytics.py](apps/api/askdata_api/analytics.py)、[main.py](apps/api/askdata_api/main.py)、[pythonSandboxClient.ts](apps/web/src/lib/pythonSandboxClient.ts)、[/api/analytics/run](apps/web/src/app/api/analytics/run/route.ts)、[/api/sandbox/execute](apps/web/src/app/api/sandbox/execute/route.ts)、[/canvas](apps/web/src/app/canvas/page.tsx)）：FastAPI 扩展 `/api/analytics/run` 支持接收真实 SQL 返回行（`records`/`stages`/`history`）并补齐 `funnel` 漏斗瓶颈算子；新增 `validate_sandbox_python_ast()` + `execute_sandbox_python()`（`python3 -I` 子进程隔离、禁止危险模块与动态执行函数）及 `POST /api/sandbox/execute`；Web 侧通过 `ASKDATA_API_URL` 转发至 FastAPI 真沙箱（未配置时优雅回退并标注 `engine: 'ts-fallback'`）；`/canvas` 节点检查器新增「运行 Python 沙箱」按钮，实时回显执行引擎、日志与结果表。
- **单元测试**：新增 `apps/web/src/__tests__/v22MetaDbAndPythonSandbox.test.ts`（5 条用例）及 `apps/api/tests/test_analytics_and_api.py`（2 条新用例：漏斗/真实行归因与 Python 沙箱执行/AST 拦截）；全仓共 **23 个 Vitest 文件（186 条用例）** + **12 条 pytest 用例**。

### v0.21.0 — 模型组动态路由与真实探活、Anthropic 协议适配、服务端实时审计日志与多轮上下文记忆
- **模型组动态路由与 Anthropic 协议支持**（[workbenchStore.ts](apps/web/src/lib/workbenchStore.ts)、[llmClient.ts](apps/web/src/lib/llmClient.ts)、[modelGateway.ts](apps/web/src/lib/modelGateway.ts)、[/api/models/probe](apps/web/src/app/api/models/probe/route.ts)、[/settings/models](apps/web/src/app/settings/models/page.tsx)）：在 `workbenchStore` 持久化 `modelGroups` 并提供 `resolveActiveModelSlot('fast'|'omni'|'agent')` 动态路由；`llmClient.ts` 新增 **Anthropic `/messages`** 协议适配（`x-api-key`、`anthropic-version`、独立 `system` 字段与文本块解析）；新增异步 `liveProbeModelGateway()` 并在模型设置页启用「实时探活」按钮（兼容 OpenAI `/models` 与 Anthropic `/messages`）。
- **服务端实时审计日志自动落库**（[workbenchStore.ts](apps/web/src/lib/workbenchStore.ts)、[/api/ask](apps/web/src/app/api/ask/route.ts)）：新增 `appendAuditLog()`（最多保留 500 条并原子落盘 `workbench.json`），`/api/ask` 每次真实 SQL 问数或语义指标问数均自动记录 `AuditLogItem`（含执行步骤、耗时与仅限服务端审计的 `executedSql`，非分析师响应继续物理剥离 SQL 与 `debugMeta`）。
- **单对话多轮上下文记忆**（[nl2sql.ts](apps/web/src/lib/nl2sql.ts)、[liveAsk.ts](apps/web/src/lib/liveAsk.ts)、[AskDataContext.tsx](apps/web/src/context/AskDataContext.tsx)、[/chat/[id]](apps/web/src/app/chat/%5Bid%5D/page.tsx)）：打通 `history`（最近 6 轮、单条 ≤240 字）从追问输入框 → `/api/ask` → `buildPrompt`（NL2SQL）与 `chatCompletion` 摘要提示词的完整传递链路，并清理 `AskDataContext.tsx` 中的重复 `fileDatasetId` 字段。
- **单元测试**：新增 `apps/web/src/__tests__/v21ModelRoutingAuditAndMultiTurn.test.ts`（5 条用例覆盖真实 HTTP 探活、Anthropic 协议、模型槽位路由、审计日志写入、多轮历史截断与 `/api/ask` 权限剥离；共 22 个 Vitest 测试文件、181 条用例）。

### v0.20.0 — Excel/CSV 多工作表真问数闭环、SQL Server 视图血缘与表筛选、公开只读分享与 AI Search 嵌入
- **Excel/CSV 多工作表真问数闭环**（[fileImport.ts](apps/web/src/lib/fileImport.ts)、[/api/files](apps/web/src/app/api/files/route.ts)、[/api/ask](apps/web/src/app/api/ask/route.ts)、[Modals.tsx](apps/web/src/components/Modals.tsx)、[AskDataContext.tsx](apps/web/src/context/AskDataContext.tsx)）：新增 `buildSampleWorkbookBase64()` 与 `GET /api/files?sample=xlsx` 一键加载双工作表 `.xlsx` 示例；`import_excel` 弹窗支持 `.xlsx/.xls/.csv/.tsv` 上传建表与自动 PII 脱敏；`/api/ask` 支持按 `fileDatasetId` 或智能体绑定文件数据源编译只读 SQL（禁 `SELECT *`）并在内存中真实执行聚合/明细查询，强校验隐藏字段（`HIDDEN_COLUMN_BLOCKED`）、按表规则脱敏、生成 `chartSpec` 并剥离非分析师 SQL。
- **SQL Server 视图血缘解析、表筛选与 6 组语义类型**（[dbConnector.ts](apps/web/src/lib/dbConnector.ts)、[connectorCatalog.ts](apps/web/src/lib/connectorCatalog.ts)、[/settings/datasources/new](apps/web/src/app/settings/datasources/new/page.tsx)、[/settings/datasources/[id]](apps/web/src/app/settings/datasources/%5Bid%5D/page.tsx)）：新增 `extractViewDependencies()`（去注释、剔除 CTE 别名）并在 SQL Server `syncSchemaAndLineage` 中采集 `sys.views` + `sys.sql_modules` 视图血缘边；数据源向导第 3 步补齐 Schema 下拉筛选、表名搜索与「全选当前筛选」；数据源详情支持 6 组 `ASKTABLE_SEMANTIC_TYPES` 下拉编辑、「单表无损重同步」与「安全删除数据源」（被智能体引用时拦截 409）。
- **首页智能体绑定、澄清选项点击续问与公开只读分享/嵌入**（[page.tsx](apps/web/src/app/page.tsx)、[/chat/[id]](apps/web/src/app/chat/%5Bid%5D/page.tsx)、[workbenchStore.ts](apps/web/src/lib/workbenchStore.ts)、[/api/share](apps/web/src/app/api/share/route.ts)、[/share/[id]](apps/web/src/app/share/%5Bid%5D/page.tsx)、[proxy.ts](apps/web/src/proxy.ts)、[AppShell.tsx](apps/web/src/components/AppShell.tsx)、[navigation.ts](apps/web/src/lib/navigation.ts)）：首页支持选择问数智能体、过滤 `scope === 'dashboard'` 技能并按 `python` 开关守护 Excel 导入；对话页支持 `assumptionNote` 提示、可点击 `clarifyOptions` 选项及携带 `agentId`/`fileDatasetId` 追问；新增免登录只读分享页 `/share/[id]`（独立外壳、开关关闭返回 404 `SHARE_DISABLED`、物理剥离 SQL）与 AskTable **AI Search / CRM 侧边栏 `<iframe>` 嵌入代码**；修复 `pick_agent_datasource` 匹配 `id`/`name` 并为新建技能弹窗补齐 `scope` 选择与四段结构化模板。
- **构建零警告优化**：为 [persistence.ts](apps/web/src/lib/persistence.ts) 动态 `path.join`/`fs.*` 添加 `/*turbopackIgnore: true*/`，消除 Turbopack 全量项目 trace 警告。
- **单元测试**：新增 `apps/web/src/__tests__/v20ExcelAskShareAndLineage.test.ts` 覆盖视图依赖解析、双工作表 `.xlsx` 真实问数与隐藏列拦截、公开分享开关/免登录 `proxy.ts` 放行与 SQL 剥离（共 21 个 Vitest 测试文件）。

### v0.19.0 — 工作台元数据服务端持久化、元数据驱动问数闭环与技能/智能体全生命周期
- **统一工作台服务端持久化与采集表落盘**（[workbenchStore.ts](apps/web/src/lib/workbenchStore.ts)、[/api/workbench](apps/web/src/app/api/workbench/route.ts)、[/api/collections](apps/web/src/app/api/collections/route.ts)）：基于既有 `.askdata` 原子持久化体系（`persistence.ts`），把数据源、表字段语义、指标开放开关、智能体、技能、业务文档、审计日志、反馈与采集表统一持久化到服务端 `workbench.json` / `collections.json`；内置 SQL Server 与 MySQL 双引擎元数据 DDL 构建器（`buildMetaSchemaDdl`）、三层备注优先级合并（`人工 > 库注释 > AI`，≤255 字符）、无损单表重同步（保留人工备注、脱敏、隐藏与 Value Index）、以及被智能体引用时安全删库拦截（`DATASOURCE_IN_USE` / HTTP 409）。
- **元数据感知问数与动态图表**（[/api/ask](apps/web/src/app/api/ask/route.ts)、[Charts.tsx](apps/web/src/components/Charts.tsx)、[/chat/[id]](apps/web/src/app/chat/%5Bid%5D/page.tsx)）：在完整保留 `v0.17–v0.18` 成员会话令牌权威校验与 `liveAsk` 真实 SQL 执行的前提下，服务端直接读取 `workbenchStore` 中的指标开放开关、非隐藏字段、`sampleValues` 值索引、业务文档关键词、智能体数据源绑定（空绑库拦截 `AGENT_NO_DATASOURCE`）与能力开关（`clarify` 主动澄清 / `chart` 开关控制 `chartSpec`）；新增 `DynamicDataChart`（`line`/`bar`/`pie`/`scatter`/`waterfall`），对话页支持元数据引用条、按 `chartSpec` 显隐图表页签及分析师「收入训练集 / 提取为技能」快捷按钮。
- **技能全生命周期与智能体协同治理**（[skillEngine.ts](apps/web/src/lib/skillEngine.ts)、[/api/skills/assist](apps/web/src/app/api/skills/assist/route.ts)、[/skills](apps/web/src/app/skills/page.tsx)、[/dashboard](apps/web/src/app/dashboard/page.tsx)、[/agents/[id]](apps/web/src/app/agents/%5Bid%5D/page.tsx)）：内置 11 套 AskTable 结构化官方技能模板，支持 `scope`（`both`/`chat`/`dashboard`）隔离；从对话/看板提炼技能时自动剥离具体数值、日期、大区与个人 RLS 条件，强校验来源对话已绑定智能体（`CHAT_NOT_BOUND_TO_AGENT`）及对话打磨前必须挂载智能体（`SKILL_NOT_MOUNTED`）；智能体详情新增共享范围（`shareScope`）、业务文档 `title`/`description`/`keywords` 失焦自动保存、审计日志筛选与运行内检索、以及反馈跳转溯源对话、正向一键收入 `/api/training` 与负向 3 个改进快捷项。
- **GitHub Pages 静态原型同步**（[docs/prototype/index.html](docs/prototype/index.html)）：同步上线「实时读取元数据与值索引」追溯标注、技能「适用范围 / 对话打磨」及数据源「AES-256 凭据加密持久化 / 单表重同步（保留人工备注）」入口，保持零点击抖动。
- **单元测试**：新增 `apps/web/src/__tests__/v19WorkbenchSkillsAndAgents.test.ts`（覆盖服务端持久化与三层备注合并、安全删库、`/api/ask` 读取工作台元数据与能力开关、11 官方技能模板与提炼/打磨规则，共 20 个 Vitest 测试文件）。

### v0.18.0 — 成员身份与会话绑定（成员访问令牌）
- **成员访问令牌 (`memberToken.ts` + `/api/members/token`)**：为成员签发绑定身份的令牌（格式 `.mt_v1.<成员id>.<随机盐>.<签名>`），每次签发轮换 salt 使旧令牌立即失效；支持吊销；校验同时核对 HMAC 签名与成员侧 salt。
- **登录支持成员令牌 (`/api/auth/login`)**：`{ memberToken }` 登录后签发的会话 Cookie 为携带成员身份的 `v2` 令牌（`v2.<过期>.<成员id>.<签名>`），仍兼容旧版 `v1` 令牌；登录页新增「成员访问令牌」输入框。
- **服务端权威不可伪造**：`/api/ask` 与 `/api/sql/generate` 优先读取**会话中的成员身份**；开启访问口令后无会话直接 401；请求体 `memberId` 与会话成员不一致返回 `MEMBER_IDENTITY_MISMATCH`（ask 拦截、generate 403）。会话成员缺少角色变量时仍按 `MEMBER_ROLE_VARIABLES_MISSING` 拦截。
- **成员令牌管理权限**：`/api/members/token` 要求已登录；会话已绑定成员时只能管理自己的令牌（`FORBIDDEN`）；成员页新增「签发/轮换」「以该成员登录」按钮与令牌一次性展示。
- **界面收敛**：欢迎页「以成员身份提问」选择器在会话已绑定成员时禁用并显示当前会话身份，避免与登录身份冲突。
- **界面身份同步**：会话绑定成员后，全局体验角色自动对齐该成员的数据角色（管理层/执行层/分析师），角色切换器锁定并提示「角色由服务端成员身份决定」；欢迎页成员选择器同步禁用。
- **单元测试**：新增 `v18MemberSessionBinding.test.ts`（16 条：v2 令牌、成员 id 清洗、成员令牌签发/轮换/吊销、登录/状态/令牌接口、ask 与 generate 的会话成员校验、认证配置回退）（共 19 个测试文件、170 条用例）。

### v0.17.0 — 成员角色变量参与服务端 RLS 决策（MEMBER_ROLE_VARIABLES_MISSING）
- **服务端成员登记表 (`memberStore.ts` + `/api/members`)**：成员记录含项目角色、数据角色与**角色变量**（如 `region=[CN_EAST]`、`user_id=[u_1028]`），落盘到 `$ASKDATA_DATA_DIR/members.json`；`GET /api/members?id=` 直接解析某成员的行级过滤值，缺失时返回 `MEMBER_ROLE_VARIABLES_MISSING`。
- **`/api/ask` 与 `/api/sql/generate` 支持 `memberId`**：提供成员 id 时以其**数据角色 + 角色变量**为准，覆盖客户端传入的 `role`；受限角色缺少必需变量（管理层 `region`、执行层 `user_id`）时直接拦截，绝不降级为全量查询。真实问数链路把解析出的取值注入 RLS（`region_code IN <值>` / `owner_user_id = <值>`）。
- **界面接入**：欢迎页问数框新增「以成员身份提问」选择器（按成员提问时服务端权威判定权限）；「项目成员」页新增服务端变量表并可刷新；补齐变量弹窗的保存动作会同步写入服务端成员登记表。
- **项目导出/导入扩展**：导出文件新增 `members`（含角色变量），导入时以新成员副本方式落库并回报 `imported.members`。
- **单元测试**：新增 `v17MemberVariables.test.ts`（10 条：种子成员与缺失变量、角色映射、变量解析与多值、成员接口、`/api/ask` 与 `/api/sql/generate` 的成员权限、导出导入成员）（共 18 个测试文件、152 条用例）。

### v0.16.1 — 生产启动脚本与 standalone 静态资源修复
- **启动脚本 ([scripts/start-prod.sh](scripts/start-prod.sh))**：`--build`（或在无产物时自动构建）后把 `.next/static` 与 `public` 复制进 `.next/standalone`，再以 standalone 目录为 cwd 执行 `node server.js`；修复直接运行 `next start`（standalone 模式下 EADDRINUSE 与 `server.js` 路径）及静态 chunk 404 的问题。
- **实测**：standalone 启动后首页与 `/_next/static/chunks/*` 均返回 200，Playwright 验证页面水合、SPA 导航（`/` → `/dashboard`）与用户菜单（导出/导入项目配置）全部正常。
- **单元测试**：`v16Deployment.test.ts` 增加启动脚本断言（共 17 个测试文件、141 条用例）。


### v0.16.0 — 访问口令保护与生产部署（Docker / docker-compose / systemd）
- **访问口令保护 (`auth.ts` + `src/proxy.ts` + `/api/auth/login|logout|status`)**：设置 `ASKDATA_ACCESS_PASSWORD` 后，全部页面与 API 需登录；未设置时保持开放，便于本地演示。会话 Cookie 为 HMAC 签名令牌（默认 7 天，`httpOnly` / `SameSite=Lax`，HTTPS 下自动 `Secure`），签名密钥优先 `ASKDATA_SECRET`、否则由口令派生；口令比较走 SHA-256 定长比较避免时序侧信道。
- **登录页与登出**：新增 `/login`（独立外壳渲染，登录后回跳 `next` 参数），分析师用户菜单新增「退出登录」；Proxy 对页面跳转到登录页、对 API 返回 `401 UNAUTHORIZED`，并豁免 `_next/static`、`_next/image` 与 `favicon.ico`。
- **生产部署文件**：新增多阶段 [Dockerfile](Dockerfile)（基于 Next standalone 产物、非 root 运行、带 HEALTHCHECK）、[docker-compose.yml](docker-compose.yml)（持久化卷、口令/密钥/模型环境变量、`restart: unless-stopped`）、[deploy/askdata-web.service](deploy/askdata-web.service) 与 [deploy/askdata-web.env.example](deploy/askdata-web.env.example)，`next.config.ts` 开启 `output: 'standalone'`。
- **受管重启验证**：用本机 `systemctl --user restart ask-data` 重启 8086 预览服务后，本地与 https://crm.51wudi.com/ 均返回 200；另起一个开启口令的实例验证了「无 Cookie 跳登录/401 → 正确口令登录成功 → 错误口令 401」完整链路。
- **单元测试**：新增 `v16AuthPassword.test.ts`（12 条：配置、令牌签发/过期/篡改、口令比较、登录/登出/状态接口、Proxy 放行与拦截）与 `v16Deployment.test.ts`（4 条：Dockerfile、compose、systemd、proxy matcher）（共 17 个测试文件、140 条用例）。


### v0.15.0 — 项目导出与导入（对齐 AskTable 管理员项目导入）
- **项目导出 (`projectExport.ts` + `GET /api/project/export`)**：导出数据源连接配置（含账号与密码）、训练集（问题 + 正确 SQL）、AI 字段值索引为 JSON，响应头提示「含明文密码，请按凭证文件保管」；与 AskTable 一致，不包含业务数据、对话、看板、成员与权限。
- **项目导入 (`importProjectBundle` + `POST /api/project/import`)**：请求体即导出文件 JSON，生成**新的项目命名空间**（`project_*`）而不覆盖原项目；连接以副本登记、训练集与值索引写入带项目后缀的 dataset，问题重复或 SQL 未通过校验的条目会被跳过并逐条回报（`skipped`）。
- **界面入口**：分析师用户菜单新增「导出项目配置」（直接下载 `askdata_project_export.json`）与「导入项目配置」弹窗（选择/粘贴 JSON 后导入并回报新增数量与跳过项）。
- **单元测试**：新增 `v15ProjectExportImport.test.ts`（7 条）覆盖导出内容与下载、导入命名空间隔离、旧版本拒绝与跳过项回报、HTTP 路由（共 15 个测试文件、124 条用例）。


### v0.14.0 — 文件数据源（CSV / Excel 上传）、服务端状态持久化与密码加密
- **CSV / TSV / Excel 上传数据源 (`fileImport.ts` + `/api/files`)**：支持 `.csv` / `.tsv` / `.txt` / `.xlsx` / `.xls`（Excel 逐个工作表解析，首行为表头），限制与 AskTable 对齐（单文件 ≤ 20MB、表 ≤ 50 列、最多 20 个工作表、行数超 20000 截断）；字段名自动去重规范化。
- **类型推断与自动脱敏**：按采样值推断 `varchar / bigint / decimal / date / datetime / boolean`；自动识别并脱敏手机号、邮箱、联系人、身份证号、银行卡号列（原始明文不落盘），并把字段元数据（语义类型、AI 索引、脱敏、隐藏）写入 `tableMeta`；同时计算空值率、去重值数、最值与前 5 个样例值。
- **文件数据集只读查询引擎 (`fileQuery.ts` + `/api/files/query`)**：内存执行受限只读 SQL，支持 `SELECT`（列/聚合/别名）、`WHERE`（= != > >= < <= LIKE IN IS NULL AND/OR 括号）、`GROUP BY`、`ORDER BY`、`LIMIT` 与 `COUNT/SUM/AVG/MIN/MAX`；同样强制禁止 `SELECT *`、未知表/字段返回明确错误码。
- **服务端状态持久化 (`persistence.ts`)**：连接登记、训练集、字段值索引与文件数据集默认落盘到 `$ASKDATA_DATA_DIR`（默认 `<cwd>/.askdata`），写入采用「临时文件 + rename」原子替换、权限 0600、坏文件自动备份为 `.corrupt-*`；进程重启后自动恢复，无需重新登记连接。
- **密码加密落盘**：配置 `ASKDATA_SECRET`（≥8 位）后连接密码以 AES-256-GCM 加密保存，未配置则明文落盘并在状态接口标注；`ASKDATA_PERSIST=off` 可整体关闭持久化（单元测试默认关闭，不污染仓库）。
- **UI**：数据源向导第 1 步新增文件上传面板（上传即解析、展示表清单与脱敏列、前 5 行脱敏预览）；数据接入页新增「文件数据集查询」面板，可按数据集/工作表执行只读 SQL；静态原型同步加入文件数据源导入演示。
- **单元测试**：新增 `v14FileDatasets.test.ts`（11 条：CSV 引号解析、类型推断、PII 脱敏、Excel 内存工作簿解析、SQL 引擎与 API）与 `v14Persistence.test.ts`（6 条：原子写/损坏备份/加密解密/重启水合）（共 14 个测试文件、119 条用例）。


### v0.13.1 — Golden SQL 收录直写训练集、NL2SQL few-shot 闭环
- **分析画卷「收录 Golden SQL」直写服务端训练集 (`/api/golden/save` + `semanticStore.ts`)**：通过只读 / 禁 `SELECT *` / 表名带 schema 校验后，样本同步写入训练集（问题 + SQL），返回 `training.sampleId`；问题重复时返回 `DUPLICATE_QUESTION` 但不影响 Golden SQL 本身收录成功。
- **画布入口透传数据源标识**：从当前节点 SQL 的 `FROM` 表名推断 `dataset`，训练样本按数据源隔离，NL2SQL 提示词按数据源召回相似样本。
- **单元测试**：新增 2 条用例覆盖 Golden SQL 直写训练集与失败不落库（共 12 个测试文件、102 条用例）。

### v0.13.0 — 服务端训练集（few-shot）、AI 字段值索引、SQL 静态性能分析
- **训练集服务端实现 (`semanticStore.ts` + `/api/training`)**：支持「问题 + 正确 SQL」样本的保存、列表、相似问题召回、启用/停用与删除；保存校验对齐 AskTable：只读、禁用 `SELECT *`、表名必须 `schema.table`、同一数据源问题不可重复；`/api/training?question=` 返回相似样本召回。
- **AI Value Index (`semanticStore.ts` + `/api/indexes`)**：基于数据画像采样值为字符串字段建立去重值索引（单值 ≤ 256、去重上限 50000、单数据源 10 个索引字段，超限返回明确错误码）；数据源详情页「构建 Value Index」改为真实构建，完成后给出每个字段的成功/失败明细。
- **NL2SQL 提示词注入 (`nl2sql.ts`)**：构建提示词时按问题召回最多 3 条训练集样本作为 few-shot 参考，并注入字段值索引命中（把问题中的口语/简称映射到库中实际值）；`/api/sql/generate` 与真实问数链路透传 `dataset` 标识。
- **SQL 静态性能分析 (`sqlPerformance.ts` + `/api/sql/performance`)**：不连数据库即可对只读 SQL 打分（A/B/C/D）并给出改进建议，覆盖 `SELECT *`、无 `WHERE`、缺 `LIMIT/TOP`、字段上套函数、前置通配 `LIKE '%'`、`JOIN` 无 `ON`、多 `OR`、多层子查询与直查 ODS 原始表。
- **数据接入页新增面板**：可对当前 SQL 一键做性能分析；可把「问题 + SQL」收录进训练集（留空 SQL 时使用当前 SQL）。
- **静态原型 (`docs/prototype/index.html`)**：数据源页签新增「SQL 性能分析 / 训练集」视图，支持离线演示性能评分与训练集收录校验。
- **单元测试**：新增 `src/__tests__/v13SemanticTuning.test.ts`（14 条用例），覆盖训练集校验/召回/接口、值索引构建与限制/提示解析、性能分析规则与接口、提示词注入（共 12 个测试文件、100 条用例）。


### v0.12.0 — 主键与库注释采集、表/字段备注来源对齐 AskTable、训练集 SQL 校验
- **SQL Server / MySQL 元数据更完整 (`dbConnector.ts`)**：SQL Server 同步时新增采集主键（`sys.indexes` 主键列）、字段注释与表描述（`sys.extended_properties` 的 `MS_Description`）；MySQL 同步补充表注释（`information_schema.TABLES.TABLE_COMMENT`），字段白名单/注释与表备注一起写入语义元数据，保持「人工 > 库注释 > AI」的来源优先级。
- **训练集（Golden SQL）收录校验升级 (`auditAndGolden.ts` + `/api/golden/save`)**：除只读校验外，新增禁止 `SELECT *` 与「表名必须 `schema.table` 完整书写」校验，与 AskTable 训练集保存校验一致；分析画卷收录提示同步更新。
- **表名完整性校验独立生效 (`securityGateway.ts`)**：`requireSchemaQualified` 不再依赖是否传入元数据，任何角色调用都会校验表名带 schema；`TABLE_NOT_QUALIFIED` / `TABLE_NOT_FOUND` 便于 NL2SQL 与训练集复用。
- **数据源详情页**：表备注可编辑（人工覆盖、255 字上限），字段备注限 255 字；血缘同步优先使用已登记连接与实时表清单。
- **单元测试**：新增 5 条用例覆盖表/字段注释映射、训练集 SQL 校验、schema 限定校验与实时结果脱敏（共 11 个测试文件、89 条用例）。


### v0.11.0 — 对话问数打通真实只读 SQL 执行链路（RLS 前置注入 + 报错自动修正重试）
- **真实问数链路 (`apps/web/src/lib/liveAsk.ts` + `/api/ask`)**：当对话请求携带已登记连接 id 与已同步的表语义时，不再只返回内置演示指标，而是走「表语义 → NL2SQL（大模型或本地模板）→ 只读/表存在/禁止 `SELECT *` 校验 → 按角色注入 RLS → 只读执行 → 结果行 PII 脱敏 → 摘要生成」完整链路；对话页「数据表」页签与 CSV 导出直接展示这批真实结果行。
- **权限在查询执行前改写 (`ROLE_RLS`)**：管理层注入 `region_code IN CN_EAST`、执行层注入 `owner_user_id = u_1028`；找不到角色对应的行过滤字段时直接拦截（`RLS_FIELD_NOT_FOUND`），不降级为全表查询。
- **报错回传模型修正**：SQL 执行因字段/语法错误失败时，把数据库错误原文回传模型修正后重试一次（`attempts` 与执行链路中标注）；策略类拦截（表白名单、敏感列、`SELECT *`、缺角色变量）不重试，直接拦截返回。
- **SQL 泄露防护**：真实结果 DTO 对管理层/执行层仍做 `stripSensitiveDtoForRole` 物理剥离 `sql`、`debugMeta` 等字段（单元测试断言），分析师保留完整 SQL 与调试信息。
- **对话请求携带连接上下文**：`createChat` 自动取当前数据源在服务端的连接 id 与该数据源已同步的表字段语义一并提交，未登记连接时保持原有演示结果路径不变。
- **单元测试**：新增 4 条用例覆盖 live 链路连接缺失拦截、RLS 字段缺失拦截、`/api/ask` 路由选择与 SQL 物理剥离（共 11 个测试文件、86 条用例）。


### v0.10.0 — 对齐 AskTable 核心链路：服务端连接登记、元数据同步与画像、NL2SQL、限流重试、真实结果集
- **服务端连接登记（`connectionStore.ts` + `/api/connections`）**：连接密码只保存在服务端进程内存中，前端只拿 `connectionId`；`/api/connectors/test`、`/api/connectors/tables`、`/api/connectors/schema`、`/api/connectors/query`、`/api/datasources/profile`、`/api/sql/generate` 均支持 `connectionId`，避免密码落入浏览器存储。
- **表清单与字段注释同步（`connectorCatalog.ts` / `dbConnector.ts` + `/api/connectors/tables`）**：MySQL 读取 `information_schema.TABLES/COLUMNS/KEY_COLUMN_USAGE`，SQL Server 读取 `sys.tables` + `sys.extended_properties(MS_Description)` + 主外键，返回表/视图、行数估算、表注释、字段注释与主外键类型。
- **数据画像采样（`profileSampleColumns` / `profileTableColumns` + `/api/datasources/profile`）**：只读采样 ≤100 行，统计空值率、去重值数、最小值/最大值与前 5 个样例值；表名做合法标识符校验，防止采样 SQL 注入。
- **新数据源向导打通真实元数据**：三步向导在第 2 步登记连接并读取真实表清单（可全选/清空/重新选表），第 3 步同步表结构、字段注释与血缘，并把字段语义元数据写入 `tableMeta`；数据源详情页新增连接登记卡片、实时表清单、数据画像表与「导入全部表字段到语义元数据」。
- **NL2SQL 生成与安全校验（`nl2sql.ts` + `/api/sql/generate`）**：用表与字段备注构造提示词调用大模型，生成结果必须通过只读校验、**禁止 `SELECT *`**、表白名单与「表必须存在于元数据」校验；执行报错时把数据库错误原文回传模型修正重试；未配置模型时自动退化为本地确定性生成器。
- **模型限流自动重试（`llmClient.ts`）**：429/503/529 与 5xx 按指数退避自动重试（默认 3 次，`LLM_MAX_RETRIES` 可调），优先遵循 `Retry-After`，带整体 deadline；`/api/ask` 改为共用该客户端，调用失败时静默回退本地确定性引擎并在执行链路里标注重试次数。
- **对话结果返回真实聚合结果集**：`/api/ask` 返回 `data.columns / data.rows / rowCount / resultNote`，统一经 PII 脱敏后返回；对话页「数据表」页签渲染真实结果并支持 CSV 导出、复制表格、保存到 Tables；**指标开放权限改由服务端判定**，不再信任客户端传入的 `metricOpen`。
- **安全网关加固**：修复 `FROM (子查询)` 可绕过表白名单的问题（递归提取所有 FROM/JOIN 引用）；新增 `validateNoSelectStar`、已知表白名单校验（`TABLE_NOT_FOUND`）与「表名必须 `schema.table` 完整书写」校验（`TABLE_NOT_QUALIFIED`）供 NL2SQL 使用。
- **静态原型（`docs/prototype/index.html`）**：新增 NL2SQL 演示视图（生成 SQL、敏感列拦截、结果表）、按指标区分的对话结果表，以及第 3 步选表勾选界面。
- **实时查询结果脱敏与 `SELECT *` 拦截**：`/api/connectors/query` 返回的行统一经 `maskRowPii` 脱敏（手机/邮箱/人名/身份证/银行卡），执行前新增禁止 `SELECT *`（`SELECT_STAR_BLOCKED`，保留 403 白名单优先级）；字段脱敏下拉补齐「银行卡号」。
- **表备注可编辑**：数据源详情页的表备注改为可编辑输入框（人工备注优先级最高，255 字上限），字段备注加 255 字上限提示。
- **血缘同步走已登记连接**：详情页「同步表结构与血缘」改用 `connectionId` 与实时表清单中的完整表名，避免重复传输密码。
- **单元测试**：新增 `src/__tests__/v10AskTableParity.test.ts`（23 条用例），覆盖元数据映射、数据画像、连接登记与脱敏、NL2SQL 校验与回退、429 重试、`/api/ask` 结果集与服务端权限判定（共 11 个测试文件、82 条用例）。


### v0.9.0 — 数据库接入向导、表结构与血缘关系同步、查询闭环
- **完整数据库接入目录**（[connectorCatalog.ts](apps/web/src/lib/connectorCatalog.ts)）：对齐参考截图扩展至 26 种数据源（`Excel / CSV`、`工作簿`、`MySQL`、`SQL Server`、`PostgreSQL`、`PolarDB MySQL/PG`、`OceanBase`、`达梦`、`虚谷`、`TiDB`、`Oracle`、`GaussDB`、`TDSQL MySQL/PG`、`金仓 KingbaseES`、`GBase 8c`、`崖山 YashanDB`、`DAP`、`瀚高 HighGo`、`海量 Vastbase`、`羲和 Halo`、`Databricks SQL`、`ClickHouse`、`Doris`、`StarRocks`），补充连接说明与 `可用 / Pro / One` 分层标识。
- **表结构与血缘关系同步 API**（[dbConnector.ts](apps/web/src/lib/dbConnector.ts)、[/api/connectors/schema](apps/web/src/app/api/connectors/schema/route.ts)）：新增 `syncSchemaAndLineage()`，在 MySQL（`information_schema.COLUMNS` / `KEY_COLUMN_USAGE`）与 SQL Server（`INFORMATION_SCHEMA.COLUMNS` / `sys.foreign_keys`）下实时只读采集表字段、主外键与依赖血缘；离线或 Databricks 场景提供确定性预览快照 `buildFallbackSchemaLineage()`。
- **Web 工作台 UI 升级**（[LineageGraph.tsx](apps/web/src/components/LineageGraph.tsx)、[/settings/datasources/new](apps/web/src/app/settings/datasources/new/page.tsx)、[/settings/datasources/[id]](apps/web/src/app/settings/datasources/%5Bid%5D/page.tsx)）：升级 3 步添加向导（`1 选择类型 → 2 配置连接 → 3 同步表结构与血缘`），支持悬停说明卡片、表结构字段预览、分层血缘图（`ODS → DWD → DWS → 语义指标`）及「保存并去查询数据」直达 SQL 控制台。
- **GitHub Pages 静态原型同步**（[docs/prototype/index.html](docs/prototype/index.html)）：在线原型同步上线「添加数据源向导」、「表结构与血缘」与「只读数据查询」三大子视图，保持零点击抖动。
- **单元测试**：新增 `apps/web/src/__tests__/v9SchemaLineage.test.ts` 覆盖目录完整性、血缘快照、API 路由与原型页集成。

### v0.8.1 — 修复 GitHub Pages 静态原型页点击“抖动”问题
- **消除同页重绘弹跳 (`docs/prototype/index.html`)**：移除 `renderMain()` 中每次点击都执行的同步重排 `void mc.offsetWidth` 与全页 `fade-in` 回放，仅在实际切换页面时触发轻微淡入；将 `@keyframes fadeIn` 改为纯透明度过渡（移除 `translateY(3px)` 垂直位移）。
- **固定滚动槽与滚动位置**：在 `html` 添加 `scrollbar-gutter: stable; overflow-y: scroll;` 消除滚动条显隐引起的水平位移；为「技能」「自动化」左侧列表添加 `data-scroll-key` 并在同页点击时恢复滚动位置，右侧详情面板改为 `justify-start` 顶部锚定，避免标题随内容长度上下跳动。
- **回归测试 (`apps/web/src/__tests__/deployWorkflow.test.ts`)**：新增防抖动断言，防止后续改动重新引入强制重排或位移动画（共 9 个 Vitest 测试文件、52 条用例）。

### v0.8.0 — GitHub Actions CI 自动测试门禁与 GitHub Pages 免费静态自动部署（commit `addeba0`）
- **自动部署工作流 (`.github/workflows/deploy-pages.yml`)**：每次推送 `main` 或发起 PR 自动执行：
  1. `test` 任务：运行 `apps/web` 的 **Vitest**（`pnpm test`）与 **ESLint**（`pnpm run lint`），以及 `apps/api` 的 **pytest**（`pytest -v tests`）。
  2. `build` / `deploy` 任务：测试全部通过后，自动打包静态交互原型（`docs/prototype/index.html` + `404.html` + `.nojekyll`）并发布至 **GitHub Pages**（访问地址：`https://davewooo.github.io/ask_data/`）。
- **静态托管与全栈说明**：GitHub Pages 仅托管纯静态页面（无法运行 Node.js API Route 与 `mssql`/`mysql2` 实时数据库直连）；完整 `apps/web` 工作台请在本地或服务器上以默认端口 **`8086`** 运行。
- **单元测试扩充 (`apps/web/src/__tests__/deployWorkflow.test.ts`)**：验证 workflow 触发分支、测试门禁及静态入口文件存在性（共 9 个 Vitest 测试文件、51 条用例）。

### v0.7.0 — 数据接入（SQL Server / MySQL 连接器）、添加数据源向导与采集表（commit `a0aea5f`）
- **服务端数据库只读连接器 (`apps/web/src/lib/dbConnector.ts` + `mssql` / `mysql2`)**：
  - 新增 `POST /api/connectors/test`（连接探测、版本与表清单发现，密码脱敏返回 `******` 且不落浏览器存储）与 `POST /api/connectors/query`（执行前强制通过 `validateReadOnlySql`、表/列白名单与可选 RLS 校验，自动注入 `SET LOCK_TIMEOUT 5000` / `TOP 1000` 或 `MAX_EXECUTION_TIME(15000)` / `LIMIT 1000`）。
- **三步「添加数据源」向导 (`apps/web/src/app/settings/datasources/new/page.tsx`)**：对照参考截图实现 `1 选择类型（文件 / 数据库 / 大数据）→ 2 配置连接（主机、端口、用户名、密码、DB 与测试连接）→ 3 添加数据表` 完整流程。
- **数据接入查询台 (`apps/web/src/app/settings/connections/page.tsx`)**：支持切换 **SQL Server 2022 (1433)** / **MySQL 8.0 (3306)** 实时测试连接并执行只读 SQL 查询。
- **采集表管理 (`apps/web/src/app/settings/collections/page.tsx` + `GET/POST /api/collections`)**：支持采集表 KPI 统计、搜索过滤、登记新采集表与触发增量同步，并在治理侧栏与 `数据源`、`指标库` 互通。
- **单元测试扩充 (`apps/web/src/__tests__/v7Connectors.test.ts`)**：新增 6 条连接器与采集表用例（共 8 个 Vitest 测试文件、49 条用例）。

### v0.6.0 — FastAPI + SQLGlot Python 后端骨架与 pytest 单元测试落地（commit `64dbc3b`）
- **后端目录 (`apps/api/`)**：补齐架构蓝图中的 Python 后端工程：
  - `askdata_api/security_gateway.py`：基于真实 **SQLGlot AST** 的四级零信任多方言安全网关（单条只读校验、表/列白名单、括号防 `OR` 绕过 RLS 注入、`tsql` / `mysql` / `databricks` 转译、PII 脱敏与非分析师 DTO 递归剥离 SQL）。
  - `askdata_api/semantic_loader.py`：直接加载共享 `semantic_models/crm/*.yaml` 仓库，支持同义词与 Pre-RAG 角色硬过滤。
  - `askdata_api/analytics.py`：确定性 Python Shapley Mix-Rate 归因分解与 OLS 80% 置信区间预测算子。
  - `askdata_api/main.py`：暴露 FastAPI 接口（`GET /health`、`GET /api/semantic/models`、`POST /api/transpile`、`POST /api/ask`、`POST /api/analytics/run`）。
- **Python 单元测试 (`apps/api/tests/`)**：新增 `test_security_gateway.py`、`test_semantic_loader.py`、`test_analytics_and_api.py`（通过 `apps/api/.venv/bin/pytest` 运行）。

### v0.5.0 — 全站页面互联可点击改造与路由链接完整性单测（commit `c92944c`）
- **顶栏与侧栏全可点击 (`navigation.ts` + `AppShell.tsx`)**：抽离 `getBreadcrumbSegments()`，将顶栏面包屑全部改为可点击分段导航；左上角 `AskData CRM` 品牌 Logo 与「最近对话」栏标题均支持一键回到首页发起新对话。
- **业务页与治理页双向互链**：
  - 首页 [page.tsx](apps/web/src/app/page.tsx)：输入框底部智能体徽章直达 `/agents/a_funnel`。
  - 对话问数页 [chat/[id]/page.tsx](apps/web/src/app/chat/[id]/page.tsx)：「业务口径」页签为分析师新增直达 `/settings/metrics/[id]` 入口。
  - 智能体详情页 [agents/[id]/page.tsx](apps/web/src/app/agents/[id]/page.tsx)：绑定数据源直达 `/settings/datasources/[id]`，挂载技能直达 `/skills`。
  - 数据看板页 [dashboard/page.tsx](apps/web/src/app/dashboard/page.tsx)：「全部数据表」列中来源、所属智能体、刷新计划分别可点击跳转至数据源、智能体与自动化页。
  - 自动化页 [automations/page.tsx](apps/web/src/app/automations/page.tsx)：执行智能体直达 `/agents/[id]`，投递目标直达 `/dashboard`。
  - 治理设置页：`roles` ↔ `members` ↔ `policies/[id]` ↔ `datasources/[id]` ↔ `metrics` 实现全链路双向跳转。
- **路由与链接完整性单测 (`apps/web/src/__tests__/navigationLinks.test.ts`)**：自动扫描全部 `href` / `router.push` / `navGo`，断言零死链且所有静态页面均可从导航触达（共 7 个测试文件、43 条用例）。

### v0.4.0 — 审计日志防注入导出、Golden SQL 只读校验与自动化试运行引擎（commit `017a986`）
- **审计日志导出 (`auditAndGolden.ts` + `POST /api/audit/export`)**：支持将智能体执行审计记录导出为带 UTF-8 BOM 与**防 Excel 公式注入转义**的 CSV 或结构化 JSON；已接入「智能体详情 → 审计日志」页签。
- **Golden SQL 入库校验 (`auditAndGolden.ts` + `POST /api/golden/save`)**：在分析画卷点击「收录 Golden SQL」时强制执行只读 SQL 安全校验，阻断非查询语句或纯注释节点误入样本库。
- **自动化试运行执行器 (`automationRunner.ts` + `POST /api/automations/run`)**：定时任务试运行真实调用报告引擎并按执行身份匹配 RLS 范围，异动监控执行阈值校验并返回预警状态；已接入「自动化」页并渲染试运行结果卡片。
- **单元测试扩充 (`apps/web/src/__tests__/v4Engines.test.ts`)**：新增 8 条单元测试（共 6 个测试文件、40 条用例）。

### v0.3.0 — 补齐第四张主题宽表、自动报告导出引擎与模型/数据源探活适配器（commit `6d32656`）
- **第四张 Phase 2 主题宽表 (`semantic_models/crm/sales_activity.yaml`)**：补齐 `dws_crm_sales_activity_wide`，新增线索平均首响时长、高意向商机跟进覆盖率、商机阶段推进率 3 项指标，并在 `glossary.yaml` 补齐同义词；消除 `semanticLayer.ts` 的 3 条 Turbopack 动态 `fs` trace 构建警告。
- **自动经营报告导出引擎 (`reportExporter.ts` + `POST /api/reports/export`)**：支持一键生成结构化 **Markdown** 与可打印 **HTML / PDF** 经营周/月报，在「数据看板」页顶部接入 **导出 MD 报告** 与 **导出 HTML / PDF** 按钮。
- **模型网关探活器 (`modelGateway.ts` + `POST /api/models/probe`)**：实现 Endpoint URL 合法性校验、协议路径检查（`/chat/completions` / `/messages`）与内网隔离模式识别，并接入「模型组管理」页 **探测** 按钮。
- **多引擎只读数据源适配器 (`datasourceAdapter.ts` + `POST /api/datasources/probe`)**：封装 SQL Server 2022、MySQL 8.0、Databricks 只读安全参数规范与 SQL 干跑探活校验，并接入「数据源管理」页 **探测连接** 按钮。
- **单元测试扩充 (`apps/web/src/__tests__/v3Engines.test.ts`)**：新增报告导出、模型探活与数据源适配器单元测试，并同步更新 `semanticLayer.test.ts` 与 `apiRoutes.test.ts` 断言（共 5 个测试文件、32 条用例）。

### v0.2.0 — 默认端口 8086、Vitest 单元测试体系与四大核心引擎落地（commit `ffe03d4`）
- **端口与工程规范**：`apps/web` 的 `dev`/`start` 脚本与 `.env.example` 默认端口统一调整为 **`8086`**；接入 **Vitest 5**（`apps/web/vitest.config.mts`）并要求所有新功能与改动均运行单元测试通过后自动提交 GitHub。
- **GitOps 声明式语义层 (`semantic_models/crm/*.yaml` + `semanticLayer.ts` + `/api/semantic/sync`)**：新增 `opp_funnel.yaml`、`lead_conversion.yaml`、`customer_lifecycle.yaml`、`glossary.yaml`；新增 5 项二期指标（平均赢单周期、加权商机预测额、有效线索获客成本 CPL、净收入留存率 NDR、客户流失率）与业务同义词词典；指标库页接入 **同步 YAML** 与 **导出 YAML** 真实按钮。
- **四级零信任多方言安全网关 (`securityGateway.ts` + `/api/transpile` + `/api/ask`)**：支持去注释只读防注入（拦截多语句、DDL/DML、`sys.*`/`information_schema`）、非分析师表白名单（仅 `dws_crm_*`）与敏感列拦截（`impl_cost`、`net_rev` 等）、`WHERE (...) AND <RLS>` 括号防 `OR` 绕过、缺失角色变量 `MEMBER_ROLE_VARIABLES_MISSING` 硬拦截、T-SQL `CAST(... AS FLOAT) / NULLIF` 与 `TOP` 自动改写、手机号/邮箱/人名 PII 脱敏及 DTO 递归物理剥离 SQL。
- **本地确定性沙箱引擎 (`analyticsEngine.ts` + `/api/analytics/run`)**：落地精确守恒的 Shapley Mix-Rate 归因分解、漏斗瓶颈识别与 P0/P1/P2 行动建议、OLS 线性回归 80% 置信区间预测；升级「导入 CSV 临时分析」弹窗支持真实文件读取、示例线索填充与自动 PII 脱敏入库。
- **在线红队与回归评测执行器 (`evalRunner.ts` + `/api/eval/run`)**：将智能体「评测基准」页签升级为真实执行 16 项方言转译、RLS 防绕过、注入拦截、DTO 零泄露、PII 脱敏与归因守恒断言。
- **单元测试套件 (`apps/web/src/__tests__/*.test.ts`)**：覆盖 `securityGateway`、`semanticLayer`、`analyticsEngine` 及全部 5 个 API Route 与端口配置断言。

### v0.1.0 — Next.js 16 Web 工作台基线（commit `c53be73`）
- 完成 17 个 App Router 页面（工作台 8 页 + 治理设置 9 页）、AskTable v4.2 Vanilla CSS 双主题设计系统、16 个交互弹窗、`localStorage` 状态持久化及基础 `/api/ask`、`/api/transpile` 接口。

## 四阶段里程碑速览

- **Phase 0（3~5 天）**：完成原型评审（Gate 0，已同步 HTML v3 高保真原型）。
- **Phase 1（Week 1~2）**：接入 SQL Server 2022/MySQL 只读宽表 + DeepSeek，交付带三层角色与逐指标开关的 Web MVP（`apps/web` 页面与四大引擎原型已就绪）。
- **Phase 2（Week 3~8）**：扩容至 4 张 CRM 宽表与 60+ 指标，上线本地隔离 Python 归因预测沙箱与自动化周/月报（Gate 2：报告自动化 ≥ 80%、Benchmark ≥ 92%）。
- **Phase 3（Month 3+）**：平滑接入 Databricks 并切换内网私有化大模型。
