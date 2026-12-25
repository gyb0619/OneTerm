# 一学期 OneTerm 技术参考文档

**作品名称**：一学期 OneTerm（口号：一学期，一张图）  
**交付版本**：`v1.0.0`（2026-12-25 终版，含 65 次细粒度 Git 提交演进）  
**开源仓库**：`https://github.com/gyb0619/OneTerm`  
**技术栈**：React `18.3.1` + TypeScript `~5.6.2` + Vite `6.4` + Tailwind CSS `3.4` + Zustand `5.0` + ECharts `5.6` | Spring Boot `4.1.1` (JDK `21` 虚拟线程) + SQLite WAL + Flyway V1~V3 + Apache POI `5.4.0`  

---

## 一、项目概述与核心能力

**一学期 OneTerm** 是面向在校大学生的智能教务日程整合与考前复习规划系统，围绕「AI 处理非结构化语义，确定性算法守住计算与安全底线」构建完整闭环：
- **多模态课表导入与 DeepSeek 图像理解（`/extract`）**：支持周次 `.xls/.xlsx` 课表展开、`.txt`、粘贴文本及 PNG/JPEG/WebP 魔数校验图片；原图与识别文本并排对照与放大灯箱；防提示词注入演示样本。
- **周视图日历、冲突智能调解与负载热力图（`/calendar`）**：左闭右开 `[start, end)` 纯算法核检出冲突，提供无重叠候选改期槽位与协调文案一键应用；拖拽改期保留跨午夜天数跨度；加权热力图与 20 周任务密度分析。
- **考前复习倒排与多端导出（`/calendar`）**：单科考点智能提炼、避冲倒排与逾期任务一键顺延重排；离线 Canvas 导出「一学期，一张图」高清长图 PNG；内嵌多级 `VALARM` 闹钟的标准 RFC 5545 `.ics` 导出。
- **推理思考链 RAG 智能问答（`/qa`）**：SQLite `float32` BLOB 向量余弦检索与 Okapi BM25 降级双路策略，动态注入 `Asia/Shanghai` 基准时间，流式展示 4 步「检索与推理过程」时间轴、引用跳转与可执行日程动作卡片。
- **19 规则安全沙箱知识点可视化工坊（`/visualize`）**：生成单文件交互式算法/网络协议动画 HTML，后端校验 19 条违禁规则与 100KB 上限，前端置于 `sandbox="allow-scripts"` 无同源隔离 iframe 渲染并展示 4 步安全门禁条。
- **全站统一交互与效率增强**：原生 `<dialog>` `Modal`、Top-Layer `popover="manual"` 全局轻提醒 `ToastHost`、统一 `CustomSelect`、全链路 Token 知情同意确认、全局 `Ctrl+K` 命令面板与智能右键快捷菜单。

---

## 二、角色体系与权限矩阵

系统按 `Asia/Shanghai` 自然日 `00:00` 统计并限制每日 Token 额度（默认 `100,000 Tokens/天`）：

| 角色 | 鉴权方式 | 数据隔离边界 | 关键权限 |
| :--- | :--- | :--- | :--- |
| **普通用户（`USER`）** | Session Cookie + `XSRF-TOKEN` 双校验 | 全表强制 `WHERE user_id = ?`，跨租户越权返回 `404` | 导入课表、冲突检测与调解、复习倒排、RAG 问答、可视化工坊、导出 `.ics` / 海报、切换已启用偏好模型 |
| **管理员（`ADMIN`）** | Session Cookie + `XSRF-TOKEN` + `ROLE_ADMIN` | 同上 + 管理面审计 | 创建/启停用户、重置密码与解锁账号、配置 AES-256-GCM 加密模型节点、查阅全站 Token 调用日志 |

---

## 三、系统架构与关键模块

### 3.1 前端架构（`frontend/src/`）
- **业务特性模块（`features/`）**：`auth/`（预填登录与自助注册双模式门户，含交互后校验与显隐密码）、`calendar/`（周视图、拖拽改期、冲突调解弹窗、ECharts 负载统计、复习计划、快速测试提醒弹窗、离线海报 `posterExporter.ts`）、`extract/`（周次课表与 AI 多模态导入、防注入样本、原图灯箱、Blob URL 自动回收）、`qa/`（动态实时快捷提问、4 步思考链时间轴、引用卡片、可执行动作卡片）、`visualize/`（4 步安全门禁条、无同源沙箱预览、源码切换）、`admin/`（模型双支持管理、用户额度与调用日志）。
- **共享层（`shared/`）**：`Modal.tsx`（原生 `<dialog>.showModal()` 锁定底层 `inert`、点外关闭、降级 Portal 下拉兼容）、`ToastHost.tsx`（`popover="manual"` + `latestToastId` 重升 Top Layer）、`CustomSelect.tsx`（替换全部 14 处原生 `<select>`）、`TokenConfirmModal.tsx`、`CommandPaletteModal.tsx`、`ContextCommandMenu.tsx`、`ReminderCenter.tsx`（支持忽略/延后/自定义提前量与带时间戳 `tag` 防折叠桌面通知）、`httpClient.ts`（自动附带 `X-XSRF-TOKEN`）与 `useSseStream.ts`。

### 3.2 后端架构（`backend/src/main/java/com/oneterm/`）
共 8 个高内聚业务包，严格遵循 **Controller 轻薄化 -> Service 编排事务 -> `core` 纯算法核无框架依赖**：
- `auth/`：`SecurityConfig`（`ActiveUserStatusFilter` 实时核验停用/降权、`CSRF` 双 Cookie 核验、`Referrer-Policy`）、`AuthService`（BCrypt、自助注册最小权限 `USER`、5 次锁号 `423`、`changeSessionId()` 防会话固定）、`AdminInitializer`。
- `admin/`：`AdminController` & `AdminService`（用户额度管理、`validateSafeBaseUrl` SSRF 拦截、`llm_config` AES-256-GCM 加密与尾号脱敏）。
- `extract/`：`ExtractController`、`EventController`、`ExtractService`（PNG/JPEG/WebP 魔数校验、虚拟线程异步 SSE）、`EventService`（入库同步 RAG 切片）、`core/`（`EventJsonParser`、`SpreadsheetTextExtractor`、`TimetableWeekParser`）。
- `calendar/`：`CalendarController`、`CalendarService`、`ReminderService`、`ReminderStateRepository`、`core/`（`ConflictDetector`、`ConflictFreeSlotFinder`、`WorkloadCalculator`、`ReviewPathScheduler`、`IcsExporter`、`CalendarTimeUtils`）。
- `qa/`：`QaController`、`QaService`（虚拟线程 SSE、动态基准时间注入）、`core/`（`Retriever`、`TextChunker`、`QaActionParser`）。
- `visualize/`：`VisualizeController`、`VisualizeService`（失败自动重试单次）、`core/HtmlSandboxValidator`（19 条违禁规则 + 100KB 上限 + 注入主题拦截）。
- `llm/`：`RoutingLlmGateway`（`followRedirects(Redirect.NEVER)`、四级路由优先级）、`MockLlmGateway`、`AesGcmCrypto`、`TokenUsage`。
- `common/`：`SseAsyncConfig`（Java 21 虚拟线程）、`SseEventPublisher`、`GlobalExceptionHandler`（脱敏 `INTERNAL_ERROR`）、`WebSpaAndDocsConfig`（`/assets/**` 与 `/samples/**` 双路径 + 离线调试台）、`SecurityCurrentUserProvider`。

---

## 四、大模型双支持路由与环境变量策略

系统支持**「操作系统环境变量直连」**与**「管理后台加密库表配置」**双模式，调度优先级如下：
1. 用户显式指定的偏好模型（`users.preferred_model_id`）；
2. 管理后台数据库中已启用的模型配置（`llm_config`，`api_key_encrypted` 采用 AES-256-GCM 加密）；
3. 宿主环境变量模型（`DEEPSEEK_API` / `DEEPSEEK_API_KEY` 自动联动对话与 `deepseek-flash` 图像理解；兼容 `OPENAI_API_KEY`、`VISION_API_KEY`、`EMBEDDING_API_KEY`）；
4. 内置 `MockLlmGateway`（无外部 Key 或 `ONETERM_MOCK=true` 时自动降级，零外网可跑通全流程）。

---

## 五、纵深安全防线清单

1. **实时会话校验与防会话固定**：每次请求回查 `users.enabled` 与角色/额度（停用即销毁 Session 返回 `401`）；登录调用 `changeSessionId()`。
2. **CSRF 与响应头加固**：检查 `XSRF-TOKEN` / `ONETERM_SESSION` / `JSESSIONID` Cookie；响应含 `X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy: strict-origin-when-cross-origin`。
3. **SSRF 与重定向防泄露**：模型 `baseUrl` 仅允许 `http`/`https`，拦截 `169.254.*`、`metadata.google.internal`、`0.0.0.0`、`[::]`、`fe80:`（保留 `localhost`/`127.0.0.1` 供本地部署）；`HttpClient` 禁随重定向。
4. **多租户与 SQL 安全**：100% 参数化 `JdbcTemplate` 查询，全部业务读写删强制 `user_id` 过滤，跨用户越权统一返回 `404`。
5. **内容与文件安全**：图片上传校验 PNG/JPEG/WebP 魔数头；可视化 HTML 19 条正则拦截 + 100KB 上限 + 无 `allow-same-origin` 沙箱；`.ics` 导出转义特殊字符防注入；提示词采用 XML 数据边界隔离。

---

## 六、自动化测试、评测基准与快速部署

- **后端测试**：`mvn -B -f backend/pom.xml test` → **88 项运行，0 失败，0 错误，1 项跳过**（`TimetableWeekParserTest` 使用 `assumeTrue` 防脆跳过）；`AuthAndSecurityTest` **13/13** 通过。
- **离线评测基准（`AiEvaluationBenchmarkTest`）**：恶意 HTML 拦截 **19/19 (100.0%)**、注入主题拦截 **4/4**、RAG 消融 Recall@3 **100%**（BM25 `0.937 ms` / 向量 `0.154 ms`）、200 事件压测 **`30.73 ms`**、JSON 容错/拒收 **3/3 · 4/4**。
- **前端测试与构建**：`npm --prefix frontend test` → **5/5 通过**；`npm --prefix frontend run build` → 0 错误。
- **10 分钟极速复现**：进入 `OneTerm/2_复现性声明与10分钟极速重现/` 双击 `start.bat`（内置裁剪 OpenJDK `21` `jre/`、最新 `oneterm.jar` 与零密钥干净 `data/oneterm.db`），访问 `http://localhost:8789/`；预置体验账号：`示例信息` / `Demo@123456`（ADMIN）。
