# CRM 智能数据分析与洞察平台（AskData）技术架构设计说明书

> [!NOTE]
> **文档定位**：本说明书定义 **AskData** 平台的总体分层架构、**SQL Server 2022 / MySQL → Databricks 多方言底座**、零信任 AST 安全网关、**三层角色与逐指标开放治理模型**、OpenAI-Compatible 公网/内网双模路由、双通道智能体引擎及 Web 工作台架构。配套文档：[需求与标杆选型分析报告](./01-analysis-report.md) · [实现路线图与落地治理方案](./03-implementation-roadmap.md) · [Figma 原型设计规范](./04-ui-prototype-spec.md)。

---

## 1. 架构设计五大核心原则

1. **`Semantic-First`（语义约束优先，根治 AI 幻觉）**：业务查询绝不直接面向复杂的 OLTP 交易表；所有指标、维度、枚举映射与业务同义词均由版本化的声明式语义层（MDL/YAML）统一定义并强制校验。
2. **`Multi-Dialect Portability`（多方言解耦，无痛迁移数仓）**：现网连接 **SQL Server 2022 + MySQL**，通过 `SQLGlot` 多方言编译与改写层屏蔽语法差异，确保未来迁入 **Databricks（Unity Catalog）** 时语义定义零重写。
3. **`Tiered Metric Governance`（三层角色与逐指标开放）**：严格隔离 **数据分析师（`analyst`）** 与 **管理层（`management`）/ 执行层（`execution`）**；业务层只能检索并查询已逐个开放授权的指标，且底层 SQL 脚本在服务端彻底屏蔽。
4. **`Compute-over-Guess & Zero-Raw-Rows`（本地算代猜 + 零明细行出域）**：公网 MVP 期调用 DeepSeek/OpenAI 兼容接口时，**绝不向外部 LLM 发送客户明细行数据**；归因、漏斗瓶颈与预测在本地隔离 Python 沙箱计算，仅将脱敏聚合摘要交给大模型生成解读文字。
5. **`Web-First & Extensible`（先做精 Web，接口可演进）**：现阶段集中打造多角色 **Web 工作台**；核心能力通过标准 REST/SSE 与 OpenAPI 暴露，远期可低成本扩展非 Web 端。

---

## 2. 总体“四层 + 双纵”架构全景图

```mermaid
flowchart TD
    subgraph L4["L4 多角色 Web 工作台 (Web-First)"]
        W_BIZ["智能问数页 (管理层/执行层: 仅已开放指标, 无 SQL)"]
        W_ANA["SQL 调试台 (分析师: 全量指标 + 完整 SQL + 角色预览)"]
        W_RPT["AI 归因报告中心 (周/月报 + 瀑布归因 + PDF 导出)"]
        W_GOV["指标资产与逐个开放中心 (草稿验证 + 独立开关授权)"]
        W_ADM["系统管理 (数据源 / RLS / 模型网关切换)"]
    end

    subgraph L3["L3 AI 智能体编排与模型路由层 (LangGraph)"]
        ROUTER["意图识别与角色通道路由"]
        FAST["快通道: ChatBI (受控编译 / 调试模式 + 口径卡)"]
        DEEP["慢通道: 自动报告 DAG (并行取数 + 本地归因 + 建议)"]
        SANDBOX["本地隔离 Python 沙箱 (Pandas / Statsmodels / Prophet)"]
        LLMGW["OpenAI-Compatible 网关 (DeepSeek / OpenAI / 未来内网私有化)"]
        DEEP --> SANDBOX
        ROUTER --> FAST
        ROUTER --> DEEP
        FAST --> LLMGW
        DEEP --> LLMGW
    end

    subgraph L2["L2 声明式语义层、指标发布库与混合 RAG"]
        CAT["metric_catalog 指标发布库 (draft/verified/published + 角色开关)"]
        MDL["CRM 声明式语义层 (YAML / 方言无关逻辑公式)"]
        RAG["混合 RAG 检索 (前置角色硬过滤 + BM25 + pgvector)"]
        GOLD["Golden SQL 案例库与枚举字典"]
        CAT --> RAG
        MDL --> RAG
        GOLD --> RAG
    end

    subgraph L1["L1 多方言安全网关与数据底座"]
        GW["SQLGlot 多方言安全网关 (T-SQL / MySQL / Databricks + AST RLS/CLS)"]
        MSSQL["SQL Server 2022 (只读从库 / RCSI / TOP N)"]
        MYSQL["MySQL 8.0 (只读视图 / LIMIT N)"]
        DBX["Databricks SQL (Unity Catalog 远期插槽)"]
        META["元数据与审计库 (PostgreSQL + pgvector + Redis)"]
        GW --> MSSQL
        GW --> MYSQL
        GW -.未来接入.-> DBX
        GW --> META
    end

    subgraph V1["纵轴 A: 安全与分级治理"]
        SEC["SSO / 三层角色 / 逐指标白名单 / 零明细行出域 / 审计日志"]
    end

    subgraph V2["纵轴 B: LLMOps 评测与飞轮"]
        EVAL["Langfuse 追踪 / Golden Benchmark / 点踩纠错闭环"]
    end

    W_BIZ --> ROUTER
    W_ANA --> ROUTER
    W_RPT --> ROUTER
    W_GOV --> CAT
    W_ADM --> LLMGW
    FAST --> RAG
    DEEP --> RAG
    FAST --> GW
    DEEP --> GW
    SEC -.-> L4
    SEC -.-> L3
    SEC -.-> L1
    EVAL -.-> L3
    EVAL -.-> L2
```

---

## 3. 各层核心模块详细设计

### 3.1 L1：多方言数据底座（SQL Server 2022 / MySQL → Databricks）

#### （1）四大 CRM 主题宽表/只读分析视图建模

> [!IMPORTANT]
> **防锁表与性能铁律**：现网 CRM 若直接从 SQL Server 2022 / MySQL 交易库查询，**绝不直连几十张 OLTP 原始表**。请先在只读副本/报表库沉淀以下 **4 张 DWS 面向主题宽表或物化分析视图**（MVP 先落地前 2 张）：

| 宽表名称 | 数据粒度 | 核心维度字段 | 核心度量字段 | 刷新策略 | 支撑场景 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `dws_crm_lead_conversion_wide` | 单条线索 | 线索日期、大区、城市、来源渠道、广告计划、评级、行业、是否有效、归属销售/团队 | 线索数、有效线索数、MQL 标记、SQL 标记、转化耗时（小时）、投放成本 | T+1 | **MVP 默认**：线索渠道 ROI 分析 |
| `dws_crm_opp_funnel_wide` | 单个商机 | 创建/预计关单/实际赢单月、阶段 `stage_code`、产品线、客户等级、大区、团队、输单原因 | 商机金额、加权预测金额、是否赢单/输单、赢单周期（天）、未跟进天数 | T+1 | **MVP 默认**：销售漏斗转化分析 |
| `dws_crm_customer_lifecycle_wide` | 客户 × 月度 | 月份、首次签约月（Cohort）、行业、大区、CSM、续约状态、健康度 | 签约额、ACV、累计回款、续约/增购/流失标记、NDR 分子分母 | T+1 / 月锁 | 二期：客户续约/流失与 NDR |
| `dws_crm_sales_activity_wide` | 销售 × 日 × 商机 | 行为日期、大区、团队、跟进方式、意向标签 | 跟进次数、有效触达时长、首响时长、拜访数、推进阶段数 | T+1 | 二期：销冠行为与跟进督办 |

#### （2）`SQLGlot` 多方言编译与差异适配矩阵

所有语义指标仅使用 **统一标准方言逻辑公式**，执行前由 `SQLGlot` 根据目标数据源动态转译并注入保护参数：

| 差异维度 | **SQL Server 2022 (`tsql`) — 现网主力** | **MySQL 8.0 (`mysql`) — 现网并行** | **Databricks (`databricks`) — 未来演进** |
| :--- | :--- | :--- | :--- |
| 标识符引号 | `[column_name]` | `` `column_name` `` | `` `column_name` `` |
| 结果集行数限制 | `TOP N` 或 `OFFSET 0 ROWS FETCH NEXT N ROWS ONLY`（无 `LIMIT`） | `LIMIT N` | `LIMIT N` |
| **整数除法防截断** | **关键陷阱**：强制重写为 `CAST(num AS FLOAT) / NULLIF(den, 0)`（否则 `3/10=0`） | 默认浮点除法，仍加 `NULLIF(den, 0)` | 默认浮点除法，加 `NULLIF(den, 0)` |
| 日期差函数 | `DATEDIFF(day, start_dt, end_dt)` | `TIMESTAMPDIFF(DAY, start_dt, end_dt)` | `DATEDIFF(DAY, start_dt, end_dt)` |
| 命名空间规范 | `crm_dw.dbo.dws_crm_opp_funnel_wide` | `crm_dw.dws_crm_opp_funnel_wide` | Unity Catalog 三级：`catalog.crm_dw.dws_crm_opp_funnel_wide` |
| 事务隔离与防锁表 | 强制连**只读副本** + `READ COMMITTED SNAPSHOT` + `SET LOCK_TIMEOUT 5000` | 只读账号 + `/*+ MAX_EXECUTION_TIME(15000) */` | Serverless SQL Warehouse + 查询超时参数 |
| Python 驱动连接器 | `pyodbc` / `pymssql` + SQLAlchemy | `pymysql` / `aiomysql` + SQLAlchemy | `databricks-sql-connector`（零改写语义层接入） |

#### （3）基于 `SQLGlot` AST 的四级零信任安全网关

1. **只读与防注入**：仅放行单条 `SELECT / WITH ... SELECT`；拦截多语句、写操作与系统元表（`sys.*`、`information_schema`）。
2. **表白名单与限流**：仅允许访问当前角色授权的主题宽表；自动注入 `TOP 1000` / `LIMIT 1000` 与执行超时。
3. **行级权限（RLS）动态注入**：基于会话 JWT 中的 `region_codes` / `team_ids` / `user_id`，在 AST `WHERE` 节点对原条件包裹括号后合取 `AND` 过滤（兼容 CTE 与子查询）。
4. **列级拦截（CLS）与 PII 动态脱敏**：拦截敏感成本/毛利列；查询结果返回前对 `contact_phone`、`email`、`contact_name` 执行掩码脱敏。

**T-SQL（SQL Server 2022）重写示例（华东大区经理提问）**：

```sql
-- 逻辑生成 SQL
SELECT opp_owner_name, SUM(amount) AS total_amt
FROM dws_crm_opp_funnel_wide
WHERE is_won = 1 AND close_date >= '2026-10-01'
GROUP BY opp_owner_name
ORDER BY total_amt DESC;

-- 经过 SQLGlot AST 转译为 SQL Server 2022 并注入 RLS 后的实际执行 SQL
SELECT TOP 1000 [opp_owner_name], SUM([amount]) AS [total_amt]
FROM [crm_dw].[dbo].[dws_crm_opp_funnel_wide]
WHERE ([is_won] = 1 AND [close_date] >= '2026-10-01')
  AND [region_code] = 'CN_EAST'
GROUP BY [opp_owner_name]
ORDER BY [total_amt] DESC;
```

---

### 3.2 L2：语义层、三层用户体系与逐指标开放治理模型

#### （1）核心数据结构：`metric_catalog`（支撑逐个开放与审计）

在 PostgreSQL 元数据库维护指标资产目录与发布策略表，与 Git `semantic_models/crm/*.yaml` 保持双向同步：

```sql
CREATE TABLE metric_catalog (
    metric_id              VARCHAR(64) PRIMARY KEY,
    code                   VARCHAR(100) UNIQUE NOT NULL,   -- 如 opp_win_rate
    name                   VARCHAR(200) NOT NULL,          -- 如 商机赢单率
    domain_model           VARCHAR(100) NOT NULL,          -- 如 opp_funnel
    business_definition    TEXT NOT NULL,                  -- 展示给管理层/执行层的业务口径说明
    logical_sql_expr       TEXT NOT NULL,                  -- 仅分析师可见：标准计算表达式
    sql_template_override  TEXT,                           -- 仅分析师可见：复杂指标自定义 SQL 模板
    data_source_type       VARCHAR(32) NOT NULL,           -- tsql | mysql | databricks
    status                 VARCHAR(24) NOT NULL DEFAULT 'draft', -- draft | verified | published | archived
    visible_to_management  BOOLEAN NOT NULL DEFAULT FALSE, -- 独立开关：是否对管理层开放
    visible_to_execution   BOOLEAN NOT NULL DEFAULT FALSE, -- 独立开关：是否对执行层开放
    owner_user_id          VARCHAR(64) NOT NULL,
    published_by           VARCHAR(64),
    published_at           TIMESTAMPTZ,
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE metric_release_audit_log (
    id              BIGSERIAL PRIMARY KEY,
    metric_id       VARCHAR(64) NOT NULL REFERENCES metric_catalog(metric_id),
    actor_user_id   VARCHAR(64) NOT NULL,
    action          VARCHAR(64) NOT NULL, -- open_management | revoke_management | open_execution | revoke_execution | edit_sql
    before_state    JSONB,
    after_state     JSONB,
    reason          TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

#### （2）三层权限强制执行机制（杜绝 UI 隐藏式假安全）

| 角色层级 | 可见指标范围 | 底层 SQL 脚本可见性 | 问数编译模式 | 典型权限动作 |
| :--- | :--- | :--- | :--- | :--- |
| **`analyst`（数据分析师 / 管理员）** | **全部指标**（草稿、待验证、已发布、已归档） | **完全可见 + 可编辑试跑**（支持查看 T-SQL / MySQL / Databricks 三种转译结果与 AST 注入后 SQL） | **Full Schema & SQL Debug Mode**：可调试任意宽表、验证新口径、收录 Golden SQL | 开发新指标、验证 SQL、**逐个开放/撤回指标权限**、切换「模拟管理层/执行层视角」预览 |
| **`management`（管理层）** | **仅 `status='published' AND visible_to_management=TRUE`** | **严禁可见**（API 响应体物理剥离 `sql`、`table_name`、`ast_plan` 字段） | **Governed Metric Mode**：仅编译白名单内指标公式 + 强制 RLS（如大区/全公司） | 自然语言查数、看归因周/月报、**（若兼任指标管理员）参与指标审批开放** |
| **`execution`（执行层）** | **仅 `status='published' AND visible_to_execution=TRUE`** | **严禁可见**（同上，仅展示脱敏业务口径说明卡） | **Governed Metric Mode**：仅编译白名单指标 + 强绑定本人/本团队 RLS | 日常自助查个人/团队进度、未跟进线索等已开放指标 |

> [!WARNING]
> **三道服务端硬防线（缺一不可）**：
> 1. **Pre-RAG 前置硬过滤**：在向量/BM25 召回阶段即注入 `WHERE status='published' AND visible_to_<role>=TRUE`。若管理层/执行层提问涉及未开放指标，系统直接返回友好拦截提示（*“该指标尚未对当前角色开放，可联系 CRM 数据分析师申请开放”*），**绝不回退到裸表自由写 SQL**。
> 2. **SQL 编译期白名单锁**：非 `analyst` 角色生成的 SQL 只能引用其获授权指标绑定的逻辑视图与允许维度。
> 3. **API 序列化物理剥离**：后端 FastAPI Response DTO 针对 `management` 与 `execution` 角色彻底剔除 `generated_sql`、`executed_sql`、`source_table`、`column_lineage` 等技术字段——即使前端抓包或 F12 检查也无法获取 SQL 脚本。

#### （3）声明式语义 YAML 示例（`semantic_models/crm/opp_funnel.yaml`）

```yaml
model: opp_funnel
source_table: dws_crm_opp_funnel_wide
dialect_bindings:
  tsql: crm_dw.dbo.dws_crm_opp_funnel_wide
  mysql: crm_dw.dws_crm_opp_funnel_wide
  databricks: crm_prod.crm_dw.dws_crm_opp_funnel_wide
description: "CRM 商机推进与销售漏斗主题宽表，每行代表一个唯一商机"
primary_key: opp_id
default_time_dimension: create_date

dimensions:
  - name: region_name
    expr: region_name
    synonyms: ["大区", "区域", "战区"]
    security_tag: rls_region
  - name: stage_code
    expr: stage_code
    enum_mapping:
      "1": "初步接触 (Discovery)"
      "2": "需求确认 (Qualified)"
      "3": "方案报价 (Proposal)"
      "4": "商务谈判 (Negotiation)"
      "5": "已赢单 (Closed Won)"
      "6": "已输单 (Closed Lost)"

metrics:
  - code: opp_win_rate
    name: "商机赢单率"
    synonyms: ["成交率", "赢单转化率"]
    logical_expr: "CAST(COUNT(CASE WHEN stage_code = '5' THEN 1 END) AS FLOAT) / NULLIF(COUNT(CASE WHEN stage_code IN ('5', '6') THEN 1 END), 0)"
    unit: "%"
    business_definition: "统计期内已赢单商机数 ÷（已赢单 + 已输单商机数），不含进行中与测试商机。"
    release_defaults:
      status: verified
      visible_to_management: true
      visible_to_execution: false
```

---

### 3.3 L3：AI 智能体编排与 OpenAI-Compatible 模型路由

#### （1）分级权限问数端到端时序图

```mermaid
sequenceDiagram
    actor U as Web 工作台用户 (分析师/管理层/执行层)
    participant WEB as Next.js Web 工作台
    participant API as FastAPI 与鉴权序列化层
    participant AG as LangGraph 智能体引擎
    participant SEM as 指标发布库与混合 RAG
    participant LLM as OpenAI-Compatible 网关 (DeepSeek)
    participant GW as SQLGlot 多方言安全网关
    participant DB as SQL Server 2022 / MySQL
    participant PY as 本地隔离 Python 沙箱

    U->>WEB: 输入自然语言提问
    WEB->>API: 发送问题 + 会话角色 JWT
    API->>AG: 传递 question 与 role/org_scope
    AG->>SEM: Pre-RAG 按角色硬过滤召回可用指标
    alt 管理层/执行层问及未开放指标
        SEM-->>AG: 命中未授权或空集
        AG-->>API: 返回友好拦截提示
        API-->>WEB: 展示“指标尚未对当前层级开放”卡片
    else 命中授权指标或分析师模式
        SEM-->>AG: 返回语义元数据与口径 (零真实数据行)
        AG->>LLM: 请求生成逻辑 SQL 或多维分析计划 (仅发元数据)
        LLM-->>AG: 返回逻辑 SQL JSON
        AG->>GW: SQLGlot 转译为 T-SQL/MySQL + AST RLS/CLS 注入
        GW->>DB: Dry-Run 校验并执行只读查询
        DB-->>GW: 返回查询结果并在本地脱敏
        opt 复杂归因或趋势预测问题
            GW-->>PY: 下发本地脱敏 DataFrame 计算归因/预测
            PY-->>AG: 返回精确统计 JSON 与图表数据
            AG->>LLM: 仅发送聚合统计摘要生成中文结论建议
            LLM-->>AG: 返回解读文本
        end
        AG-->>API: 返回图表 + 结论 + 口径卡 + SQL 字段
        API->>API: 非 analyst 角色物理剥离 SQL 与表名字段
        API-->>WEB: 渲染响应 (分析师见 SQL 调试面板; 业务层见口径卡)
    end
```

#### （2）OpenAI-Compatible 大模型网关与公网转内网方案

通过统一环境变量与 `AsyncOpenAI` 客户端驱动，实现 **DeepSeek → OpenAI → 私有化内网** 零代码切换：

```env
# MVP 现网配置：公网 DeepSeek（OpenAI 兼容协议）
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_API_KEY=${DEEPSEEK_API_KEY}
LLM_CHAT_MODEL=deepseek-chat            # 高频意图识别 / 快通道 S2SQL
LLM_REASONER_MODEL=deepseek-reasoner    # 复杂多维归因规划 / 深度报告总结

# 未来切换示例 A：OpenAI
# LLM_BASE_URL=https://api.openai.com/v1
# LLM_CHAT_MODEL=gpt-4o-mini
# LLM_REASONER_MODEL=gpt-4o

# 未来切换示例 B：内网私有化 vLLM / SGLang / Ollama
# LLM_BASE_URL=http://llm-gateway.internal:8000/v1
# LLM_CHAT_MODEL=Qwen2.5-32B-Instruct
# LLM_REASONER_MODEL=DeepSeek-R1-Distill-Qwen-32B
```

> [!TIP]
> **公网 MVP 隐私保护策略**：在切换为内网私有化部署之前，系统强制开启 `PRIVACY_MODE=metadata_only`：
> - 生成 SQL 时，**不抽样、不发送任何真实客户行记录**给 DeepSeek/OpenAI；
> - 执行归因时，所有明细聚合、Mix-Rate 分解与异常检测都在**本地 Docker Python 沙箱**完成，发送给公网大模型做润色总结的仅是类似 `{"dimension": "华东大区", "win_rate_mom": "-4.2%", "top_drag_channel": "信息流投放"}` 的匿名化聚合统计值。

#### （3）本地受控 Python 归因与预测沙箱

- **预置 CRM 标准算子库**：① `decompose_metric_change`（Adtributor / Mix-Rate 贡献度归因）；② `detect_funnel_bottlenecks`（漏斗各阶段流失率与标杆对比）；③ `forecast_pipeline_revenue`（`statsmodels` / `Prophet` 趋势置信区间预测）。
- **沙箱隔离**：无外网权限独立容器，`CPU <= 1 Core`、`MEM <= 1GB`、`timeout <= 30s`、只读挂载脱敏 Parquet/Arrow 数据。

---

### 3.4 L4：Web 工作台优先架构（Web-First）

现阶段集中资源构建单一高内聚的 **Next.js 多角色 Web 工作台**（对应 5 大核心页面，详见 [04-ui-prototype-spec.md](./04-ui-prototype-spec.md)）：

1. **智能问数工作台（管理层 / 执行层视角）**：左侧仅列出当前角色已开放指标胶囊；中间对话展示 ECharts 图表 + 关键结论 + **业务口径说明卡（无 SQL）**；未开放指标触发友好引导卡。
2. **智能问数与 SQL 调试台（数据分析师视角）**：可看全部指标（含草稿）、完整 SQL 脚本与三方言预览切换、AST 注入后实际 SQL、执行耗时、`[收录为 Golden SQL]` 及顶部「模拟管理层/执行层视角」预览切换器。
3. **自动化归因与经营报告中心（AI Report Studio）**：销售漏斗转化 & 线索渠道 ROI 一键周/月报、KPI 异动卡、贡献度瀑布图、趋势预测与 PDF 导出。
4. **指标资产库与逐个开放授权中心（Metric Release Console）**：表格化管理全部指标 + **「开放给管理层 / 开放给执行层」双独立 Switch 开关** + 右侧 SQL/YAML 编辑试跑抽屉 + 变更审计时间轴。
5. **数据源与模型网关管理页**：SQL Server 2022 / MySQL 连接配置与 Databricks 预留插槽、RLS 规则表、OpenAI-Compatible 模型地址切换与连通性探活。

**远期预留扩展接口（Phase 4，暂不排期）**：API 层遵循 REST/SSE 与 OpenAPI 3.1 规范，未来需要时可直接外挂企业微信/飞书/钉钉机器人、CRM iframe 侧边栏与 MCP Server。

---

## 4. 推荐技术栈选型表

| 架构层次 | 推荐选型 | 选型理由 |
| :--- | :--- | :--- |
| **前端 Web 工作台** | Next.js + React + TypeScript + Tailwind + ECharts + Ant Design X | ECharts 原生擅长漏斗/瀑布归因图；Ant Design X 适配流式对话与思考卡片；Monaco Editor 用于分析师 SQL 脚本编辑 |
| **后端 API & 鉴权** | Python 3.12 + FastAPI + Pydantic v2 + SSE | 统一 Python 与 AI/统计栈，利用 Pydantic DTO 按角色物理裁剪 SQL 字段 |
| **智能体编排** | LangGraph | 支持条件路由（业务受控通道 vs 分析师调试通道）、SQL Dry-Run 自愈循环与异步报告 DAG |
| **多方言 SQL 编译与安全** | **SQLGlot** + SQLAlchemy | 纯 Python 轻量 AST 引擎，原生覆盖 `tsql`（SQL Server 2022）、`mysql`、`databricks` 三方言转译与 RLS 改写 |
| **业务数据源连接器** | `pyodbc`/`pymssql`（SQL Server 2022）、`pymysql`（MySQL）、`databricks-sql-connector`（预留） | 稳定支持现网双库与未来湖仓平滑接入 |
| **元数据库与向量库** | PostgreSQL + `pgvector`（+ `pg_trgm` / BM25） | 单库统一托管 `metric_catalog`、发布审计日志、Golden SQL 与混合 RAG 向量索引 |
| **大模型网关** | `AsyncOpenAI` / LiteLLM（OpenAI-Compatible） | 无缝支持 DeepSeek → OpenAI → 内网私有化 vLLM/SGLang |
| **Python 归因沙箱** | Docker 无外网隔离容器 + Pandas / Statsmodels | 确定性归因计算，零明细行出域 |
| **LLMOps 与评测** | Langfuse（开源自部署）+ pytest 评测流水线 | 追踪召回、方言转译成功率、RLS 越权红队测试与用户反馈 |

---

## 5. 防幻觉与质量评测体系（Eval & 主动学习飞轮）

1. **三层透明与安全平衡**：管理层/执行层看 **业务口径说明卡**（建立信任但不泄露 SQL）；分析师看 **完整 SQL + AST 注入脚本**（便于排障与治理）。
2. **离线 Golden Benchmark 必测红线**（修改语义 YAML、Prompt、切换 DeepSeek/OpenAI 或未来迁移 Databricks 前必跑）：
   - **指标白名单拦截率**：管理层/执行层越权问未开放指标或抓包探测 SQL 成功率 = **0%**（拦截率 **100%**）；
   - **SQL 执行准确率（EX）**：在 `tsql` 与 `mysql` 测试库上执行结果一致率 ≥ 90% → 92%+；
   - **RLS 行级越权拦截率**：红队攻击集拦截成功率 = **100%**；
   - **报告数值零幻觉率**：正文数字与本地沙箱 JSON 键一致率 = **100%**。
3. **反馈闭环飞轮**：管理层/执行层点踩纠偏 → 进入数据分析师待办队列 → 分析师修正 SQL 或补充同义词 → 回归评测通过 → 逐个重新确认开放。
