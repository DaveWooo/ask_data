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

## 文档导航

1. **[需求与标杆选型分析报告](./docs/01-analysis-report.md)**：痛点诊断、AskTable 拆解、2026 主流开源横向对比与已确认边界约束。
2. **[技术架构设计说明书](./docs/02-technical-architecture.md)**：SQL Server/MySQL→Databricks 多方言 `SQLGlot` 安全网关、三层角色与逐指标发布模型（SQL 物理剥离）、OpenAI-Compatible 公网/内网网关、本地 Python 沙箱。
3. **[实现路线图与落地治理方案](./docs/03-implementation-roadmap.md)**：Phase 0 Figma 原型 → Phase 1 Web MVP → Phase 2 治理与自动报告 → Phase 3 Databricks & 内网私有化。
4. **[Figma 原型设计规范与交互蓝图](./docs/04-ui-prototype-spec.md)**：Design System 与 5 大核心 Frame（业务问数台、分析师 SQL 调试台、归因报告中心、指标逐个开放授权中心、数据源与模型网关）详细线框。
5. **[可交互 HTML 高保真原型](./docs/prototype/index.html)**：支持角色切换、指标逐个开关实时联动、SQL 三方言预览与归因瀑布图/漏斗图/趋势预测预览。

## Web 工作台源码 (`apps/web`)

已基于 Next.js 16（App Router + TypeScript + Vanilla CSS）完成与 v3 交互原型对应的全套 17 个页面与 2 个 API Route：

- **工作台页面**：`/`（欢迎使用）、`/chat/[id]`（对话问数与 `/results` 工具栏）、`/agents` 与 `/agents/[id]`（6 个完整页签）、`/dashboard`（看板 Copilot 与全部数据表）、`/canvas`（分析师 3 列 DAG 分析画卷）、`/skills`（11 项 CRM 分析技能）、`/automations`（定时任务与异动监控）。
- **治理与设置页面**：`/settings/datasources` 与 `/settings/datasources/[id]`、`/settings/metrics` 与 `/settings/metrics/[id]`（三方言 SQL 与逐个开放开关）、`/settings/models`（DeepSeek / OpenAI / 内网 vLLM 路由）、`/settings/members`、`/settings/roles`、`/settings/policies` 与 `/settings/policies/[id]`。
- **服务端接口**：`POST /api/ask`（角色指标权限校验、`metadata_only` LLM 兼容调用及 SQL DTO 物理剥离）、`POST /api/transpile`（T-SQL / MySQL / Databricks 轻量转译与 RLS 预览）。

### 本地运行

```bash
cp .env.example apps/web/.env.local   # 可选：配置 DeepSeek / OpenAI 兼容环境变量
cd apps/web
pnpm install
pnpm dev                              # 启动开发服务器 (http://localhost:3000)
# 或执行生产构建：pnpm run build
```

## 四阶段里程碑速览

- **Phase 0（3~5 天）**：完成原型评审（Gate 0，已同步 HTML v3 高保真原型）。
- **Phase 1（Week 1~2）**：接入 SQL Server 2022/MySQL 只读宽表 + DeepSeek，交付带三层角色与逐指标开关的 Web MVP（`apps/web` 页面原型已就绪）。
- **Phase 2（Week 3~8）**：扩容至 4 张 CRM 宽表与 60+ 指标，上线本地隔离 Python 归因预测沙箱与自动化周/月报（Gate 2：报告自动化 ≥ 80%、Benchmark ≥ 92%）。
- **Phase 3（Month 3+）**：平滑接入 Databricks 并切换内网私有化大模型。
