# CRM 智能数据分析与洞察平台（AskData）实现路线图与落地治理方案

> [!NOTE]
> **文档定位**：本方案遵循“**原型先行、语义筑底、分层放权、自动留痕**”原则，在原有三阶段前新增 **Phase 0（Figma 原型设计评审）**，并将底层数据库（SQL Server 2022 / MySQL → Databricks）、模型路由（DeepSeek / OpenAI 兼容 → 内网私有化）、三层角色逐指标开放与 GitHub 自动同步纳入执行主线。配套文档：[需求与标杆选型分析报告](./01-analysis-report.md) · [技术架构设计说明书](./02-technical-architecture.md) · [Figma 原型设计规范](./04-ui-prototype-spec.md)。

---

## 1. 总体四阶段演进路线图

```mermaid
flowchart LR
    P0["Phase 0: Figma 原型设计 (3-5 天)"] --> G0["Gate 0: 角色视角与交互定稿"]
    G0 --> P1["Phase 1: Web MVP 验证 (W1-W2)"]
    P1 --> G1["Gate 1: 口径 ≥ 90%, 越权/SQL 泄露 0%"]
    G1 --> P2["Phase 2: 治理与自动报告 (W3-W8)"]
    P2 --> G2["Gate 2: 报告自动化 ≥ 80%, 归因 ≤ 3min"]
    G2 --> P3["Phase 3: Databricks 与内网化 (M3+)"]
    P3 --> G3["Gate 3: 零改写迁云与私有模型切换"]
```

---

## 2. 分阶段详细落地计划

### Phase 0（前置阶段，3 ~ 5 天）：Web 工作台 Figma 原型设计与评审

**阶段目标**：在编写业务代码前，先基于 [04-ui-prototype-spec.md](./04-ui-prototype-spec.md) 在 **Figma** 中完成 5 大核心页面高保真原型，明确对齐三种角色的页面边界与操作动线。

| 核心页面 / Frame | 重点验证内容 | 评审干系人 |
| :--- | :--- | :--- |
| `Page 00 - Design System` | B2B 深邃蓝白规范、ECharts 图表色板、角色与指标状态徽章 | 负责人 + 设计/前端 |
| `Frame 01 - 业务智能问数台` | 管理层 / 执行层仅见已开放指标胶囊 + 业务口径说明卡（无 SQL）+ 未开放拦截卡 | 销售运营 / 管理层代表 |
| `Frame 02 - 分析师 SQL 调试台` | 全量指标（含草稿）+ 三方言 SQL 预览 + AST 注入脚本 + 模拟业务角色视角切换 | 数据分析师 |
| `Frame 03 - 自动归因报告中心` | 销售漏斗转化与线索渠道 ROI 周/月报、KPI 异动卡、贡献度瀑布图、PDF 导出 | 负责人 + 业务主管 |
| `Frame 04 - 指标逐个开放授权中心` | **「开放给管理层 / 开放给执行层」双独立 Switch 开关** + SQL 试跑抽屉 + 审计日志 | 负责人 + 数据分析师 |
| `Frame 05 - 数据源与模型网关` | SQL Server 2022 / MySQL 配置 + Databricks 预留插槽 + DeepSeek/OpenAI 兼容切换 | 技术/运维 |

**Gate 0 准出红线**：业务、分析师与技术三方确认 Figma 原型无核心流程遗漏，且文档/原型链接已同步至 GitHub `DaveWooo/ask_data`。

---

### Phase 1（Week 1 ~ Week 2）：Web MVP 敏捷验证期

**阶段目标**：基于现网 **SQL Server 2022 / MySQL 只读副本宽表** + **公网 DeepSeek（OpenAI 兼容模式）**，聚焦默认首批 2 个高频场景（**销售漏斗转化分析 + 线索渠道 ROI 分析**），跑通带 **三层角色隔离与逐指标开放开关** 的 Web 工作台 MVP。

| 时间 | 核心工作包（Deliverables） | 关键技术产出 | 验收方式 |
| :--- | :--- | :--- | :--- |
| **Week 1：多方言底座与指标发布库** | 1. 准备 2 张只读宽表/视图：`dws_crm_opp_funnel_wide`、`dws_crm_lead_conversion_wide`<br>2. 编写首批 **20 个核心指标** `semantic_models/crm/*.yaml`<br>3. 建立 PostgreSQL `metric_catalog` 与审计表<br>4. 完成 `SQLGlot` 多方言安全网关（`tsql` / `mysql` + 防整数截断 + AST RLS 注入） | 多方言编译网关、指标发布 API、50 条 Golden SQL 种子样本 | 单元测试 100% 覆盖 T-SQL `TOP` / 整数除法 / 越权注入拦截 |
| **Week 2：Web 工作台与分层盲测** | 1. 接入 `AsyncOpenAI` 兼容网关（`deepseek-chat` / `deepseek-reasoner`）并强制 `PRIVACY_MODE=metadata_only`<br>2. 交付 Web 工作台三角色登录切换（`analyst` / `management` / `execution`）、双独立开放 Switch 开关与 API 物理剥离 SQL<br>3. 完成基础销售漏斗简报生成<br>4. 邀请内部团队盲测 50 题（含未开放指标越权测试） | Next.js Web 工作台 + FastAPI 服务 + 50 题 Benchmark 报告 | 盲测评审会 |

**Gate 1 准出红线**：
- 核心开放指标口径准确率 **≥ 90%**（基于 50 题盲测集）；
- 常规 ChatBI 查数响应耗时 **P95 ≤ 6 秒**；
- 管理层/执行层越权访问未开放指标成功率、抓包获取 SQL 脚本成功率 **= 0%**；
- 客户明细行发送至公网 DeepSeek 次数 **= 0 次**。

---

### Phase 2（Week 3 ~ Week 8 / 1~2 个月）：口径治理与自动化报告投产期

**阶段目标**：将 AskData 升级为生产级可信分析平台，扩容至 CRM 四大主题域、上线完整审批审计流与 **本地隔离 Python 归因预测沙箱**，实现周/月报自动化。

| 周期 | 核心里程碑与建设内容 | 交付产出 |
| :--- | :--- | :--- |
| **Week 3 ~ 4：语义扩容与权限体系投产** | 1. 接入剩余 2 张宽表：`dws_crm_customer_lifecycle_wide`、`dws_crm_sales_activity_wide`<br>2. 扩展至 **60+ 治理指标**（含 Cohort 留存、NDR、输单归因、跟进督办）<br>3. 上线高基数实体值对齐索引（客户名/渠道名/销售名模糊匹配）<br>4. 对接企业 SSO/组织树完成大区-团队-个人全量 RLS、PII 脱敏与指标审批审计日志 | 4 大主题语义模型 V1、实体对齐服务、完整审批发布控制台 |
| **Week 5 ~ 6：Python 沙箱与自动归因报告** | 1. 上线无外网隔离的本地 Python 归因预测沙箱（Docker 限额 + 只读 Parquet）<br>2. 沉淀 3 大 CRM 确定性算子：Mix-Rate/贡献度归因、漏斗瓶颈检测、商机收入趋势预测<br>3. 编排 LangGraph 慢通道 DAG：Web 一键/定时生成经营周/月报，支持 PDF 导出 | `packages/python_sandbox`、标准周/月报模板引擎、异步任务队列 |
| **Week 7 ~ 8：运营飞轮与 CI 评测流水线** | 1. 打通业务点踩纠偏 → 分析师待办队列 → 修正 SQL/同义词 → 入库 Golden SQL 闭环<br>2. 部署 Langfuse 全链路追踪（耗时/Token/召回/SQL 失败率）<br>3. 扩充 Golden Benchmark 至 **150 题**（含 30 题分层越权/SQL 泄露红队测试） | 治理待办 UI、Langfuse 看板、CI 自动化评测流水线 |

**Gate 2 准出红线**：
- 部门常规周报/月报**自动化成稿率 ≥ 80%**；
- 复杂多维归因报告端到端生成耗时 **≤ 3 分钟**，正文数字与本地沙箱 JSON 一致率 **100%**；
- 150 题 Benchmark 在 SQL Server 2022 与 MySQL 测试集上执行准确率 **≥ 92%**，越权拦截率 **100%**。

---

### Phase 3（Month 3+）：Databricks 数仓升级与内网私有化演进

**阶段目标**：顺滑承接企业数仓与合规升级，**不重构语义资产与上层 Web 交互**。

| 演进方向 | 核心建设内容 | 预期收益 |
| :--- | :--- | :--- |
| **Databricks 湖仓接入** | 启用 `SQLGlot` `databricks` 方言绑定（Unity Catalog 三级命名空间 + `databricks-sql-connector`），与 SQL Server 2022 / MySQL 并行或平滑切换 | 现有 60+ YAML 指标与 Golden SQL 零重写迁移，解锁大规模历史归因算力 |
| **模型切换与内网私有化** | ① 可随时切换 `LLM_BASE_URL` 至 OpenAI 对比精度；② 合规要求升级时切换至内网私有化部署（如 vLLM/SGLang 托管 Qwen/DeepSeek 蒸馏模型） | 实现 **100% 数据与元数据不出内网** |
| **可选远期扩展（非 Web）** | 仅在 Web 工作台充分成熟后，按需挂载企业微信/飞书/钉钉推送、CRM 侧边栏与 MCP Server | 保持 MVP 聚焦，保留长期演进弹性 |

---

## 3. GitHub 自动同步与协作规范（`DaveWooo/ask_data`）

根据已确认要求，本项目全程执行 **“变更即留痕、里程碑自动同步至 GitHub”** 机制：

1. **同步范围**：所有架构与分析文档（`docs/`）、Figma 设计链接与原型规范（`docs/04-ui-prototype-spec.md`）、语义 YAML（`semantic_models/`）、源码与自动化评测脚本（`evals/`）。
2. **安全红线**：`.env`、DeepSeek/OpenAI API Key、SQL Server/MySQL 连接密码及真实客户样本数据**绝对禁止提交 Git**（必须写入 `.gitignore`，仅提交 `.env.example` 脱敏模板）。
3. **提交节奏**：每个阶段/功能子任务经验证通过后自动 `git commit`（遵循 Conventional Commits：`docs:` / `feat:` / `fix:` / `test:`）并 `git push origin main`。

---

## 4. `DaveWooo/ask_data` 仓库推荐工程目录蓝图

```text
ask_data/
├── README.md                          # 项目总览与导航
├── .env.example                       # DeepSeek/OpenAI/SQL Server/MySQL 环境变量模板
├── docs/                              # 规划、架构与原型文档
│   ├── 01-analysis-report.md
│   ├── 02-technical-architecture.md
│   ├── 03-implementation-roadmap.md
│   └── 04-ui-prototype-spec.md        # Figma 原型规范与交互蓝图
├── semantic_models/                   # Git 版本化语义资产
│   └── crm/
│       ├── opp_funnel.yaml            # 销售漏斗模型 (含多方言绑定与开放默认项)
│       ├── lead_conversion.yaml       # 线索渠道 ROI 模型
│       ├── customer_lifecycle.yaml    # 客户续约/流失模型 (二期)
│       ├── sales_activity.yaml        # 销售跟进行为模型 (二期)
│       ├── glossary.yaml              # 业务术语与同义词字典
│       └── golden_sql/                # 标准 Question-SQL 样本库
├── packages/                          # 核心引擎包
│   ├── semantic_layer/                # YAML 解析、metric_catalog 同步、Pre-RAG 角色硬过滤
│   ├── security_gateway/              # SQLGlot 多方言转译 (tsql/mysql/databricks) + AST RLS/CLS
│   ├── agent_engine/                  # LangGraph 双通道 + OpenAI-Compatible 模型路由
│   └── python_sandbox/                # 本地无外网隔离执行器与 CRM 归因/预测算子
├── apps/                              # Web 应用（Web-First）
│   ├── api/                           # FastAPI (鉴权 / SQL 物理剥离 DTO / SSE / 指标发布接口)
│   └── web/                           # Next.js (问数台 / SQL 调试台 / 报告中心 / 指标开放中心)
├── evals/                             # 离线评测与红队安全测试
│   ├── benchmark_v1.jsonl
│   ├── metric_leak_redteam.jsonl      # 未开放指标 & SQL 泄露红队测试集
│   └── run_eval.py
└── infra/                             # Docker Compose / 元数据初始化脚本
```

---

## 5. 组织分工（RACI 矩阵）

| 核心工作事项 | CRM 数据与报告负责人 | 数据分析师 | 数据工程 / DBA | AI / 全栈工程师 | 管理层/执行层代表 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Figma 原型评审与角色边界确认 | **A / R** | R | C | C | R（验收体验） |
| 指标口径编写与 SQL 调试验证 | A | **R** | C | I | I |
| **指标逐个开放授权（管理/执行层）** | **A / R** | **R**（发起/授权） | I | I | I |
| SQL Server 2022 / MySQL 只读宽表与未来 Databricks 接入 | I | C | **R / A** | C | I |
| AskData 引擎 / 网关 / 沙箱 / Web 开发 | A | C | C | **R** | I |
| 越权与 SQL 泄露红队验收 | **A** | C | C | **R** | I |

---

## 6. 核心风险矩阵与应对预案

| 风险项 | 严重度 | 预防与缓解预案 |
| :--- | :---: | :--- |
| **SQL Server 2022 整数除法或锁表风险** | 极高 | `SQLGlot` 强制将除法改写为 `CAST(... AS FLOAT) / NULLIF(..., 0)`；强制连接只读副本并配置 `RCSI` + `LOCK_TIMEOUT` |
| **管理层/执行层看到未开放指标或 SQL** | 极高 | 杜绝纯前端隐藏；执行 **Pre-RAG 硬过滤 + 编译白名单 + API Response DTO 物理剥离 SQL** 三道服务端防线 + 红队 CI 必测 |
| **公网 DeepSeek/OpenAI 数据出域风险** | 极高 | MVP 期锁定 `PRIVACY_MODE=metadata_only`，零客户明细行出域；本地沙箱算完归因后仅传脱敏聚合摘要；预留内网私有化无缝切换 |
| **未来切换 Databricks 改造成本高** | 中 | 语义层仅维护逻辑表达式 + `dialect_bindings`，由 `SQLGlot` 自动完成三级命名空间与函数方言转译 |
| **业务对新工具冷启动信任不足** | 中 | Phase 0 先用 Figma 与业务代表对齐界面；每次回答附带清晰的业务口径说明卡（不泄露 SQL）与指标开放审批背书 |
