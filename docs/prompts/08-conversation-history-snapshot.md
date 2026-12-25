# 08 - 核心功能迭代与 Bug 修复完整对话快照（精简归档版）

> 本文档从项目真实研发对话记录中提取并整理（已脱敏并剔除环境冗余日志），完整保留 **5 个核心功能迭代与 Bug 引导修复** 的 Prompt 提问、AI 根因分析、修改方案及最终 Git 提交验证闭环，作为仓库演进的完整 Prompt 历史快照。

---

## 对话链 1：主控契约启动与「大模型双支持模式」架构演进

- **关联提交**：`556eea0`、`a2e1ea2`、`a21fea4`

### 1. 开发者 Prompt（阶段启动与架构扩展）
> **Prompt 1（阶段 0 启动）**：
> 阅读 `docs/PRD.md` 与 `docs/prompts/00-master.md`。全程分三阶段：阶段 0 先冻结 `openapi.yaml`、`V1__init.sql`、`CONVENTIONS.md` 与 `MockLlmGateway`，到了门禁 1 停下来汇报，禁止一次性提交。
>
> **Prompt 2（架构扩展指令）**：
> 可不可以直接调用系统环境变量里面的 API 密钥，比如 `DEEPSEEK_API` 等，如果可以做成双支持的模式。环境变量提供的配置大模型列表，可以管理员修改。

### 2. AI 方案设计与修改落地
1. **契约先行与分治**：主代理完成 Stage 0 脚手架与 OpenAPI 3.0 契约后停在门禁 1，随后并行调度 5 个子代理（`extract`、`calendar`、`qa`、`visualize`、`auth/admin`）在各自隔离目录内开发。
2. **双支持网关路由（`RoutingLlmGateway`）**：
   - 新增环境变量自动探测逻辑（读取 `DEEPSEEK_API` / `DEEPSEEK_API_KEY` / `OPENAI_API_KEY`），与管理后台 AES-256-GCM 加密入库的模型配置并存。
   - 建立四级优先级调度：**用户偏好模型 > 数据库已启用模型 > 系统环境变量模型 > 内置 Mock 网关降级**。

---

## 对话链 2：RAG 智能问答「下周时间错位」排查与上下文时间注入

- **关联提交**：`73f8961`、`7599ab0`

### 1. 开发者 Prompt（发现问题与追问）
> **Prompt**：
> 教务智能问答 (RAG) 的提示词是怎么写的，现在是 10 月 24 日，下周怎么到 11 月 4 号了？

### 2. AI 根因分析与修改建议
- **根因定位**：检查 `backend/src/main/resources/prompts/qa-v1.txt` 与 `QaService` 发现，系统提示词中仅传入了检索到的 Top-4 教务原文切片（示例数据集中在 11 月上旬），**未向模型注入当前系统基准时间（`Asia/Shanghai`）**，导致大模型将示例日程所在周直接脑补为“下周”。
- **修复方案**：
  1. 在 `QaService` 构建消息时动态获取当前 `ZonedDateTime.now(ZoneId.of("Asia/Shanghai"))`，格式化当前日期与星期并注入系统提示词顶部。
  2. 同步补充会话历史持久化（`V2__qa_history.sql`）、Markdown 富文本渲染及「开启新会话 / 多分类推荐问题」交互。

### 3. 开发者引导确认与结果
> **后续指令**：`允许新开会话，建议问题多设置几个。`
- **验证结果**：重新提问“下周三有什么课”，模型准确以系统当前日期推算“下周”时间范围并基于真实切片作答。

---

## 对话链 3：CSS `transform` 包含块陷阱导致模态弹窗被裁切的连续排查（典型 Bug 引导链）

- **关联提交**：`404b570`、`6d08582`、`80744ce`、`cfd2ffb`

### 1. 开发者多轮 Prompt 引导（从表象逼近根因）
> **第 1 轮（需求提出）**：
> 优化用户体验，加入丝滑的动画效果。
>
> **第 2 轮（首次暴露异常）**：
> `/html/body/div/div/main/div/div/div[3]/div/form` 超出屏幕边缘。
>
> **第 3 轮（精准 XPath 指出残余缺陷，拒绝表面补丁）**：
> `/html/body/div/div/main/div/div/div[3]/div` 模态框被框在了 `/html/body/div/div/main/div/div/div[3]`，导致模态框显示不完全。

### 2. AI 根因溯源与架构级修复
- **第一阶段误判与局限**：AI 最初仅给表单设置了 `max-h-[90vh]` 与内部滚动条（`6d08582`），虽缓解了高度溢出，但弹窗依然被困在局部父容器内。
- **第二阶段根因定位（被 XPath 引导后）**：
  - 在全局布局 `AppLayout.tsx` 中，页面切换使用了带 `transform: translateY(...)` 的入场动画。
  - 根据 W3C CSS 规范，**任何 `transform` 不为 `none` 的祖先元素都会创建新的包含块（Containing Block）**，导致子孙节点中的 `position: fixed` 弹窗不再相对视口定位，而是被强行裁切在 `<main>` 局部动画容器内。
- **根治方案（`cfd2ffb`）**：全面引入 `ReactDOM.createPortal(..., document.body)`，将管理后台与日历页所有模态框统一传送挂载至 `document.body` 根节点，彻底脱离外层 `transform` 包含块影响。

---

## 对话链 4：`favicon.ico` 500 连锁报错与管理后台 SQLite 连接自死锁根治

- **关联提交**：`00135e7`

### 1. 开发者 Prompt（粘贴控制台报错）
> **Prompt**：
> `favicon.ico:1 Failed to load resource: the server responded with a status of 500 ()`

### 2. AI 排查与修复方案
- **表象与根因**：
  1. 浏览器自动请求 `/favicon.ico` 时，后端静态资源与 SPA 回退路由未正确放行，触发服务端异常返回 500。
  2. 同时排查发现管理后台在 SQLite 单写连接模式下存在并发读写持有连接未及时释放导致的连接自死锁风险。
- **修复落地**：补充静态图标资源与安全放行规则，梳理并优化管理后台数据库事务边界与连接获取释放路径，消除 500 与死锁隐患。

---

## 对话链 5：跨环境可复现性防脆（`assumeTrue`）与交付规范化收尾

- **关联提交**：`f0af199`、`dc489b2`

### 1. 开发者 Prompt（工程交付与防脆指令）
> **Prompt 1（构建与防脆要求）**：
> 1. 删除此项目产生的测试文件，打包项目并放到 `./OneTerm/`，将源码与依赖包额外放到交付目录；
> 2. 更新 `README.md`，并将 `TimetableWeekParserTest` 中的断言改为 JUnit 5 的 `assumeTrue`，当找不到本地私有课表文件时安全跳过，保证外部构建必过。
>
> **Prompt 2（界面纯净度要求）**：
> 将前端展示的所有文字去 Emoji 化、去 AI 味化、去无关联内容化。

### 2. AI 执行与验证
1. 将 `TimetableWeekParserTest` 改造为 `Assumptions.assumeTrue(Files.exists(samplePath))` 条件假设，外部机器拉取源码执行 `mvn -f backend/pom.xml test` 时稳定输出 `BUILD SUCCESS`（70 项后端测试 + 5 项前端 Vitest 测试）。
2. 全量扫描 `frontend/src` 与 `MockVisualizationPresets.java`、`visualize-v1.txt`，清除所有 Emoji 与内部调试术语，并在 `qa/index.tsx` 与 `visualize/index.tsx` 加入 `stripEmojis` 兜底清洗函数，最终重新采样 8 张无杂音界面截图与 `demo.gif`。

---

## 对话链 6：国赛进阶能力演进与全学期数据集重构

- **关键落地模块**：`SseAsyncConfig`、`ConflictFreeSlotFinder`、`QaActionParser`、`RoutingLlmGateway`、`AiEvaluationBenchmarkTest`、`posterExporter.ts`

### 1. 开发者 Prompt（亮点拓展与数据真实化）
> **Prompt**：
> 1. 演示内容原本集中在单周，扩展为覆盖 `2026-09-01` 至 `2027-01-15` 的全学期真实感拟造数据，图片接入 DeepSeek 图像理解；
> 2. 补充冲刺国赛的核心亮点：防提示词注入对照演示、离线 AI 评测基准报告、一键导出「一学期，一张图」高清海报、`Ctrl+K` 与右键快捷指令、逾期复习任务一键顺延与周课表拖拽改期。

### 2. AI 架构设计与落地结果
1. **真异步流式与 Agent 闭环**：以 Java 21 虚拟线程驱动三大 SSE 端点；新增冲突无重叠候选时段查找与一键改期；RAG 问答增加 4 步检索推理时间轴与确认写入日历的动作卡片。
2. **多模态与全学期数据集**：在 `RoutingLlmGateway` 接入 DeepSeek 图像理解自动联动（`deepseek-flash`）；构造 190 条跨 `2026-09-01 ~ 2027-01-15` 全学期日程、16 项复习考点（含 2 项逾期演示项）及 2 张通知截图样本。
3. **离线可复现评测基准**：新增 `AiEvaluationBenchmarkTest` 与 `docs/EVALUATION_BENCHMARK.md`，量化输出沙箱拦截率、RAG BM25/向量消融召回率与耗时、200 事件压测及 JSON 容错/拦截率。

---

## 对话链 7：全站交互规范统一与最终 13 项安全漏洞/Bug 根治

- **验证结果**：后端 85 项 JUnit 5（0 失败，1 跳过）、前端 5 项 Vitest 全绿、生产构建 0 错误、`localhost:8789` 实机安全复测通过

### 1. 开发者 Prompt（交互规范化与上线前终审）
> **Prompt 1（体验规范化）**：
> 统一右上角轻提醒、替换项目内全部原生默认下拉选项、模态框改用拦截下层选择的原生逻辑并支持点外关闭、每次消耗 Token 前询问并支持免确认右上角提示、窄屏提前切换导航避免变形。
>
> **Prompt 2（最终检查与漏洞检测）**：
> 最后进行一次检查，确认无 bug，还有漏洞检测。

### 2. AI 审计发现与根治修复
1. **全站交互组件重构**：新增 `ToastHost`（`popover="manual"` Top Layer）、`CustomSelect`（替换全部 14 处原生 `<select>`）、原生 `<dialog>` `Modal`、`TokenConfirmModal` 与 `xl`（1280px）响应式断点提前切换。
2. **7 项后端安全加固**：
   - `ActiveUserStatusFilter` 与 `SecurityCurrentUserProvider` 实时校验停用/降权状态；
   - `SecurityConfig` 将 CSRF Cookie 判定扩展至 `ONETERM_SESSION` / `JSESSIONID`，并补充 `Referrer-Policy`；
   - `AuthService` 登录轮换会话 ID 防护会话固定攻击；
   - `AdminService` 新增 `validateSafeBaseUrl` 防 SSRF 协议/元数据 IP，`RoutingLlmGateway` 禁用重定向；
   - `HtmlSandboxValidator` 扩至 19 条拦截规则（基准拦截率 `19/19 = 100.0%`）；
   - `ExtractService` 增加 PNG/JPEG/WebP 魔数校验。
3. **6 项前端稳定性修复**：未登录拦截 `Ctrl+K`、401/403 自动清态跳回 `/login`、多日/跨午夜拖拽保留天数跨度、`ToastHost` 纳入 `latestToastId` 重升 Top Layer、`Modal` 排除降级 Portal 下拉点击、`extract/index.tsx` 及时回收图片 Blob URL。
