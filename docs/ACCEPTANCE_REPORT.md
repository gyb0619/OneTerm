# 一学期 OneTerm — 验收核对报告（对照 PRD 第 13 节与国赛进阶项）

本报告对照 `docs/PRD.md` 第 13 节验收清单、各功能模块（F1~F8）验收标准及国赛进阶能力与安全加固要求，对系统实现与自动化测试结果进行逐项核对（最新核验日期：`2026-12-25`）。

---

## 一、PRD 第 13 节核心验收清单核对

| 序号 | 验收项 | 状态 | 验证方式与对应实现证据 |
| :--- | :--- | :--- | :--- |
| 1 | **管理员首次启动自动创建，随后可创建评委账号** | **通过** | `AdminInitializer` 在启动时检测 `users` 表，若无管理员则从环境变量 `ONETERM_ADMIN_USERNAME` / `ONETERM_ADMIN_PASSWORD` 自动创建 BCrypt 加密的 `ADMIN` 账号；管理员可通过 `POST /api/admin/users` 创建评委账号（`AuthAndSecurityTest` 与 `AdminAndQuotaGatewayTest` 验证）。 |
| 2 | **评委账号登录后可完成从导入到导出的完整流程** | **通过** | 评委登录后可依次完成：周次课表/文本/图片导入与流式抽取 (`POST /api/extract/stream`) -> 核对入库 (`POST /api/events/batch`) -> 查看日历冲突与热力图 (`GET /api/calendar/overview`) -> 智能调解冲突 -> 带引用流式问答 (`POST /api/qa/ask/stream`) -> 生成「冒泡排序」「TCP 三次握手」可视化 (`POST /api/visualize/generate/stream`) -> 自动排期复习路径 (`POST /api/calendar/review-topics/schedule`) -> 导出 `.ics` 与学期海报 PNG。 |
| 3 | **Mock 模式下全流程可跑通** | **通过** | 当 `ONETERM_MOCK=true` 或无有效模型配置时，`RoutingLlmGateway` 自动委托 `MockLlmGateway`，模拟逐字 SSE 流式输出、识图、64 维归一化向量及预置可视化 HTML，无需外部 API Key 即可跑通全链路。 |
| 4 | **超出每日 token 额度时给出友好提示** | **通过** | `RoutingLlmGateway` 在每次调用（含对话、抽取、问答、可视化、识图、向量）前汇总当日（`Asia/Shanghai` 0 点起）已用 Token，达到或超过 `daily_token_limit` 时返回 HTTP `429`（`QUOTA_EXCEEDED`），由 `AdminAndQuotaGatewayTest` 验证。 |
| 5 | **用户间数据严格隔离** | **通过** | 全部业务表（`events`、`chunks`、`review_topics`、`visualizations`、`usage_log`、`qa_history`、`reminder_state`）均带 `user_id` 字段，所有读写删 SQL 强制绑定当前登录 `userId`；跨用户越权访问一律返回 `404 NOT_FOUND`。 |
| 6 | **单元测试与前端构建在 CI 中通过** | **通过** | `.github/workflows/ci.yml` 已配置后端 JUnit 5 测试、前端 Vitest 测试与 `tsc -b && vite build` 构建；最新本地实测：后端 **88 项运行，0 失败，0 错误，1 跳过（`assumeTrue`）**；前端 **5/5 通过**；生产构建零错误。 |

---

## 二、F1 ~ F8 专项验收核对

| 模块 | PRD 专项验收标准 | 核对结果 |
| :--- | :--- | :--- |
| **F1 账号与权限** | 未登录访问任何业务接口返回 401；支持自助注册普通账号（`POST /api/auth/register`，强制 `USER` 最小权限、防重名/保留名/弱密码）；连续失败 5 次锁定 10 分钟（返回 423）；用户 A 无法读取用户 B 数据；停用账号旧 Session 立即失效；登录与注册均轮换会话 ID。 | **通过**（`AuthAndSecurityTest` 13/13 覆盖） |
| **F2 导入与抽取** | 抽取结果保留原文 `sourceText`；JSON 解析失败自动重试一次；XML 数据边界防提示词注入；上传图片校验 PNG/JPEG/WebP 魔数头。 | **通过**（`EventJsonParserTest`、`ExtractAndEventIntegrationTest` 与 `AuthAndSecurityTest` 覆盖） |
| **F3 日历与冲突** | 纯函数检测完全/部分重叠冲突，首尾相接不误判；支持跨午夜重叠；标注最空天、最忙天、最忙周。 | **通过**（`ConflictDetectorTest`、`WorkloadCalculatorTest` 与 `AiEvaluationBenchmarkTest` 覆盖） |
| **F4 RAG 问答** | 向量以 `float32` BLOB 存 SQLite，余弦相似度检索 Top-4，无向量模型自动降级 BM25；支持动态注入 `Asia/Shanghai` 基准时间与引用跳转。 | **通过**（`QaCoreTest`、`QaServiceIntegrationTest` 与消融基准覆盖） |
| **F5 可视化工坊** | 生成可交互单文件 HTML；体积 <= 100KB；19 条违禁外链与导航规则拦截；前端 `sandbox="allow-scripts"`（无 `allow-same-origin`）渲染。 | **通过**（`HtmlSandboxValidatorTest` 17 项 + 19/19 基准测试 + `VisualizeServiceTest` 覆盖） |
| **F6 考前复习路径** | 知识点按考试日期倒排，避开冲突日并均衡负载写回日历；支持逾期任务一键顺延重排。 | **通过**（`ReviewPathSchedulerTest` 与 200 事件压测覆盖） |
| **F7 管理后台** | 三类模型配置，API Key 使用 AES-256-GCM 加密并脱敏展示；`baseUrl` 校验 HTTP/HTTPS 与元数据 IP 防护；上游请求禁随重定向。 | **通过**（`AdminAndQuotaGatewayTest` 与 `AuthAndSecurityTest` 覆盖） |
| **F8 导出** | 一键导出带多级 `VALARM` 闹钟的 `.ics` 日历文件与离线 Canvas 高清学期海报 PNG。 | **通过**（`CalendarServiceTest` 与前端构建验证） |

---

## 三、国赛进阶能力与防御性安全加固专项验收

| 序号 | 进阶能力 / 加固项 | 状态 | 核心实现与验证依据 |
| :--- | :--- | :--- | :--- |
| 1 | **Java 21 虚拟线程真异步 SSE** | **已落地** | `SseAsyncConfig` 启用虚拟线程执行器，`/api/extract/stream`、`/api/qa/ask/stream`、`/api/visualize/generate/stream` 真正异步推流不阻塞 Servlet 线程池。 |
| 2 | **AI 冲突智能调解与一键应用** | **已落地** | `ConflictFreeSlotFinder` 计算无重叠候选时段，支持生成调课/请假说明与一键改期同步更新 RAG 切片（`ConflictResolutionTest` 验证）。 |
| 3 | **RAG 思考链与可执行动作卡片** | **已落地** | `QaActionParser` + `CitationCardList` / `qa/index.tsx` 实时呈现 4 步检索推理时间轴与确认写入日历的动作卡片，配合动态实时快捷提问。 |
| 4 | **DeepSeek 图像理解 + 防注入演示** | **已落地** | `RoutingLlmGateway` 自动联动 `DEEPSEEK_API` 图像理解（`deepseek-flash`）；`/extract` 提供原图对照灯箱与防提示词注入演示样本。 |
| 5 | **全学期拟造演示数据集** | **已落地** | `2026-09-01 ~ 2027-01-15` 共 190 条全学期日程、16 项复习考点（含 2 项逾期演示任务）与 2 张通知截图样本。 |
| 6 | **离线高清学期海报 PNG 与快捷操作** | **已落地** | `posterExporter.ts` 离线 Canvas 导出「一学期，一张图」海报；全局 `Ctrl+K` 命令面板与智能自定义右键快捷菜单。 |
| 7 | **统一交互组件与 Token 知情同意** | **已落地** | 全局 `ToastHost`（`popover="manual"` Top Layer）、统一 `CustomSelect`（0 原生 `<select>`）、原生 `<dialog>` `Modal`、全链路 Token 消耗确认与免确认轻提醒。 |
| 8 | **窄屏提前响应与布局防挤压** | **已落地** | `AppLayout` 导航 `xl`（1280px）切换，`WeeklyCalendarView` 多档网格响应式回退，避免中小窗口文字竖排与卡片挤压。 |
| 9 | **后端 7 项安全加固与前端 6 项修复** | **已落地** | 实时停用/降权拦截、Session ID 轮换、CSRF 会话 Cookie 校验、`Referrer-Policy`、SSRF 防护与禁重定向、19 规则沙箱、图片魔数校验；修复跨账号缓存、401 自动登出、多日拖拽跨度、Top Layer 重升、Portal 下拉防误关、Blob URL 释放（`localhost:8789` 实机复测通过）。 |
