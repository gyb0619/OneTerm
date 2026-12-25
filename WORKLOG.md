# OneTerm 项目工作日志 (WORKLOG)

## 2026-12-25 16:40 — 国赛五大加分亮点落地（防注入实证、评测基准、海报导出、Ctrl+K 与自定义右键、冲刺重排与拖拽改期）

### 一、改动原因
围绕国赛五大评分权重（过程可复现性 25%、实用价值 25%、意图控制 20%、工程质量 15%、用户体验 15%），补齐大模型安全可视化实证、可量化离线评测报告、品牌点题导出物与商用级交互效率闭环。

### 二、核心变动范围
1. **亮点 #1（防提示词注入实证 + 原图高清灯箱）**：更新 [sampleData.ts](file:///d:/Code/Other/OneTerm/frontend/src/features/extract/sampleData.ts)、[extract/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/extract/index.tsx) 与 [MockLlmGateway.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/llm/MockLlmGateway.java)，新增「防注入测试」样本、特征识别隔离提示与绿色拦截实证条，并在识图模式下升级为原图与识别文本并排核对 + 高清灯箱预览。
2. **亮点 #2（AI 自动化评测基准套件）**：新增 [AiEvaluationBenchmarkTest.java](file:///d:/Code/Other/OneTerm/backend/src/test/java/com/oneterm/benchmark/AiEvaluationBenchmarkTest.java) 与实测报告 [EVALUATION_BENCHMARK.md](file:///d:/Code/Other/OneTerm/docs/EVALUATION_BENCHMARK.md)，覆盖 14 类恶意 HTML 拦截（100%）、4 类注入主题拦截（100%）、BM25 vs 向量消融 Recall@3（均 100%，向量均值 `0.117ms` / BM25 `1.028ms`）、200+ 全学期排期压测（`31.62ms`）及 JSON 容错/拦截评测（均 100%）。
3. **亮点 #3（「一学期，一张图」高清海报导出）**：新增纯前端离线 Canvas 渲染器 [posterExporter.ts](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/posterExporter.ts)，在 [calendar/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/index.tsx) 新增「导出学期图」预览与下载弹窗（1600px 宽 PNG，零外链零 Token）。
4. **亮点 #4（全局 `Ctrl+K` 命令面板 + 网页自定义右键快捷指令）**：新增 [useCommandPaletteStore.ts](file:///d:/Code/Other/OneTerm/frontend/src/shared/store/useCommandPaletteStore.ts)、[CommandPaletteModal.tsx](file:///d:/Code/Other/OneTerm/frontend/src/shared/components/CommandPaletteModal.tsx) 与 [ContextCommandMenu.tsx](file:///d:/Code/Other/OneTerm/frontend/src/shared/components/ContextCommandMenu.tsx)，扩展 [useAppStore.ts](file:///d:/Code/Other/OneTerm/frontend/src/shared/store/useAppStore.ts)、[App.tsx](file:///d:/Code/Other/OneTerm/frontend/src/App.tsx)、[AppLayout.tsx](file:///d:/Code/Other/OneTerm/frontend/src/shared/components/AppLayout.tsx) 与 [index.css](file:///d:/Code/Other/OneTerm/frontend/src/index.css)。右键菜单智能放行输入框/选中文本/`Shift+右键`，其余区域直达快捷指令与跨页导出。
5. **亮点 #5（考前冲刺过期一键重排 + 周课表拖拽改期）**：更新 [ReviewPathPanel.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/components/ReviewPathPanel.tsx)（考前冲刺进度条、过期未完成检测与一键顺延重排）、[WeeklyCalendarView.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/components/WeeklyCalendarView.tsx)（非考试日程与复习任务拖拽改期与落点高亮）及 [full-semester-review-topics.json](file:///d:/Code/Other/OneTerm/demo-launcher/dataset/full-semester-review-topics.json)（预置 2 项过期未完成示例考点）。

### 三、自测验证结果
1. **后端测试与基准**：`mvn -B -f backend/pom.xml test` **80 项运行、0 失败、1 项 `assumeTrue` 跳过**（含新增 4 项离线基准评测）。
2. **前端测试与构建**：`npm --prefix frontend test` **5/5 通过**；`npm --prefix frontend run build`（`tsc -b && vite build`）**0 错误**；原生 `<select>` 0 处、`frontend/src` / `backend/src` / `EVALUATION_BENCHMARK.md` Emoji 0 处。
3. **运行与刷库**：已重新刷入 `data/oneterm.db`（`190` 事件 / `16` 考点含 `2` 项过期未完成任务 / `2` 预置可视化），同步 `frontend/dist/*` 至 `backend/src/main/resources/static/` 并重启 `8789` 服务验活（HTTP `200`）。

---

## 2026-12-25 13:45 — 窄屏与中等视口响应式断点提前切换修复

### 一、改动原因
窄桌面/平板视口（`768px ~ 1279px`）下顶栏导航与周课表 7 列切换过晚，出现导航文字竖排折行、右侧用户区挤出视口以及周课表时间标签溢出相邻列的问题。

### 二、核心变动范围
1. [AppLayout.tsx](file:///d:/Code/Other/OneTerm/frontend/src/shared/components/AppLayout.tsx)：顶栏主导航与次级导航切换点由 `md:` 提前至 `xl:`（`1280px`），副标语延至 `2xl:`，所有导航项与状态徽标补充 `whitespace-nowrap shrink-0`。
2. [WeeklyCalendarView.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/components/WeeklyCalendarView.tsx)：周视图升级为 `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-7`，`< xl` 渲染独立卡片间距；列头与事件/复习卡片加 `min-w-0 overflow-hidden`，标签与时间区间加 `whitespace-nowrap shrink-0` 防止跨列溢出。
3. [CalendarReminderBanner.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/components/CalendarReminderBanner.tsx)、[calendar/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/index.tsx)、[SemesterWorkloadCharts.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/components/SemesterWorkloadCharts.tsx)、[ReviewPathPanel.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/components/ReviewPathPanel.tsx)、[visualize/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/visualize/index.tsx)、[qa/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/qa/index.tsx) 与 [admin/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/admin/index.tsx)：同步提前多列网格与工具条换行断点，并为 7 列热力分布外层补充横向滚动保护。

### 三、自测验证结果
1. `npm --prefix frontend test` 5/5 通过；`npm --prefix frontend run build`（`tsc -b && vite build`）零错误通过。
2. 已同步 `frontend/dist/*` 至 `backend/src/main/resources/static/` 并重启 `8789` 服务验活（HTTP `200`）。

---

## 2026-12-25 13:32 — 交互组件升级、全学期拟造数据、DeepSeek 图像理解与全局 Token 确认闭环

### 一、改动原因
1. 将日历及全站静态操作横幅统一升级为悬浮右上角轻提醒（`ToastHost`）。
2. 全面替换项目内全部 14 处操作系统默认 `<select>` 为统一品牌化自定义下拉框（`CustomSelect`）。
3. 将智能问答快捷提问由静态旧模板改为结合真实当前日期、教学周与用户实际日程动态生成的实时提问池。
4. 统一全站全部模态框/抽屉为原生 `<dialog>.showModal()` 组件（`Modal`），确保下层内容不可选中不可交互且点击框外空白处可关闭。
5. 替换集中于第 11 周的旧示例数据为覆盖 `2026-09-01` 至 `2027-01-15` 的全学期自然口语化拟造数据与示例通知截图，并打通 DeepSeek 图像理解接口（`deepseek-flash`）。
6. 落地全局 Token 消耗确认机制（含「不再提醒」与免确认模式下右上角轻提醒消耗提示），并在课表/日程导入后自动询问用户是否生成复习计划与考点。

### 二、核心变动范围
1. **后端 DeepSeek Vision 与 Token 用量回传**：更新 [RoutingLlmGateway.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/llm/RoutingLlmGateway.java) 支持自动回退至 `DEEPSEEK_API` / `DEEPSEEK_API_KEY`（`https://api.deepseek.com` + `deepseek-flash`）并增强错误摘要脱敏；扩展 [FileExtractResponse.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/extract/dto/FileExtractResponse.java)、[SuggestCourseTopicsResponse.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/calendar/dto/SuggestCourseTopicsResponse.java)、[ResolveConflictResponse.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/calendar/dto/ResolveConflictResponse.java) 与 [QaIndexResponse.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/qa/QaIndexResponse.java) 向后兼容返回 Token 用量；更新 [ExtractService.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/extract/service/ExtractService.java)、[CalendarService.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/calendar/CalendarService.java)、[QaService.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/qa/QaService.java) 与 [MockLlmGateway.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/llm/MockLlmGateway.java)；新增单测 `testDeepSeekEnvAutoProvidesVisionModel`。
2. **全学期拟造数据与示例图片**：生成 [timetable-sample.xlsx](file:///d:/Code/Other/OneTerm/demo-launcher/dataset/timetable-sample.xlsx)、[full-semester-events.json](file:///d:/Code/Other/OneTerm/demo-launcher/dataset/full-semester-events.json)（190 条，覆盖 `2026-09-01` ~ `2027-01-15`）、[full-semester-review-topics.json](file:///d:/Code/Other/OneTerm/demo-launcher/dataset/full-semester-review-topics.json)（16 项）、[notice-exam-schedule.png](file:///d:/Code/Other/OneTerm/demo-launcher/dataset/samples/notice-exam-schedule.png)、[notice-lab-change.png](file:///d:/Code/Other/OneTerm/demo-launcher/dataset/samples/notice-lab-change.png)，并同步至 `frontend/public/samples/` 与 [launcher.js](file:///d:/Code/Other/OneTerm/demo-launcher/launcher.js)。
3. **前端统一基础组件**：新增 [useToastStore.ts](file:///d:/Code/Other/OneTerm/frontend/src/shared/store/useToastStore.ts)、[ToastHost.tsx](file:///d:/Code/Other/OneTerm/frontend/src/shared/components/ToastHost.tsx)、[Modal.tsx](file:///d:/Code/Other/OneTerm/frontend/src/shared/components/Modal.tsx)、[CustomSelect.tsx](file:///d:/Code/Other/OneTerm/frontend/src/shared/components/CustomSelect.tsx)、[useTokenConsentStore.ts](file:///d:/Code/Other/OneTerm/frontend/src/shared/store/useTokenConsentStore.ts) 与 [TokenConfirmModal.tsx](file:///d:/Code/Other/OneTerm/frontend/src/shared/components/TokenConfirmModal.tsx)；更新 [index.css](file:///d:/Code/Other/OneTerm/frontend/src/index.css)、[App.tsx](file:///d:/Code/Other/OneTerm/frontend/src/App.tsx) 与 [AppLayout.tsx](file:///d:/Code/Other/OneTerm/frontend/src/shared/components/AppLayout.tsx)。
4. **业务页面全面接入**：重构 [calendar/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/index.tsx)、[ReviewPathPanel.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/components/ReviewPathPanel.tsx)、[QuickReminderTestModal.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/components/QuickReminderTestModal.tsx)、[ReminderCenter.tsx](file:///d:/Code/Other/OneTerm/frontend/src/shared/components/ReminderCenter.tsx)、[extract/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/extract/index.tsx)、[sampleData.ts](file:///d:/Code/Other/OneTerm/frontend/src/features/extract/sampleData.ts)、[qa/api.ts](file:///d:/Code/Other/OneTerm/frontend/src/features/qa/api.ts)、[qa/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/qa/index.tsx)、[visualize/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/visualize/index.tsx)、[auth/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/auth/index.tsx) 与 [admin/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/admin/index.tsx)。

### 三、自测验证结果
1. **静态与测试**：`frontend/src` 原生 `<select>` 检出 0 处、`frontend/src` 与 `backend/src` 零 Emoji 命中；`npm --prefix frontend test` 5/5 通过；`npm --prefix frontend run build` 零错误通过；`mvn -B -f backend/pom.xml test` 76 项运行、0 失败、1 项 `assumeTrue` 跳过。
2. **数据备份与灌入**：原库已备份至 `d:\Code\Other\OneTerm\data\backups\oneterm.db.bak-20261225-133124`，新库核验 `190` 条事件（`2026-09-01` ~ `2027-01-15`）、`190` 条向量切片、`16` 项复习考点、`2` 项预置可视化。
3. **运行验活**：已同步 `frontend/dist/*` 至 `backend/src/main/resources/static/` 并重启 `8789` 服务（守护任务 `task-693`）；实测 `/` 与 `/samples/notice-exam-schedule.png` 返回 HTTP `200`，`/api/calendar/overview` 返回 `190` 事件 / `16` 考点 / `6` 冲突，`/api/calendar/reminders` 以 `2026-12-25` 返回 `13` 条提醒（`7` 紧急）。

### 四、后续注意事项
- 若此前点击「不再提醒」开启了免确认模式，可点击顶栏右侧「已免确认」胶囊随时恢复 Token 消耗确认弹窗。
- 本次未执行 `git push` 或重打包 `OneTerm/` 交付包。

---

## 2026-12-25 13:00 — 国赛冲刺核心优化（真异步 SSE、首屏冲突一致性、三大 Agent 闭环）与待办归档

### 一、改动原因
1. 修复三大核心 SSE 接口在返回 `SseEmitter` 前同步阻塞的架构隐患，升级为 Java 21 虚拟线程真异步流式推流。
2. 消除首页顶部提醒横幅与冲突按钮的数量矛盾，清理冲突卡片英文枚举，并引入智能基准日回退（`smartFallback`）避免跨月评审落入空周。
3. 落地三大 Agent 级拉分亮点：排课冲突 AI 智能调解与一键改期、RAG 问答思考链实时时间轴与可执行动作卡片、可视化工坊 4 步安全门禁流水线与自愈重试外显。
4. 将演示视频升级、Git 推送、PDF 扩充、CI/README 更新与交付包重打归档至 [NATIONAL_TODO.md](file:///d:/Code/Other/OneTerm/docs/NATIONAL_TODO.md)。

### 二、核心变动范围
1. **P0-1 虚拟线程真异步 SSE**：新增 [SseAsyncConfig.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/common/SseAsyncConfig.java)；加固 [SecurityConfig.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/auth/SecurityConfig.java)（放行 `ASYNC/ERROR` 分发）与 [SseEventPublisher.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/common/SseEventPublisher.java)（`synchronized (emitter)` 并发保护）；改造 [ExtractController.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/extract/controller/ExtractController.java)、[QaService.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/qa/QaService.java)、[VisualizeService.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/visualize/VisualizeService.java) 异步执行。
2. **P0-2 首屏冲突一致性与动态基准日**：扩展 [ReminderService.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/calendar/ReminderService.java) 与 [CalendarController.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/calendar/CalendarController.java)（`smartFallback`）；改造 [CalendarReminderBanner.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/components/CalendarReminderBanner.tsx)、[ReminderCenter.tsx](file:///d:/Code/Other/OneTerm/frontend/src/shared/components/ReminderCenter.tsx)、[ConflictAlertSection.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/components/ConflictAlertSection.tsx) 与 [calendar/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/index.tsx)。
3. **P1-1 冲突智能调解与一键应用**：新增纯算法核 [ConflictFreeSlotFinder.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/calendar/core/ConflictFreeSlotFinder.java) 及 4 个调解 DTO；扩展 [CalendarService.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/calendar/CalendarService.java)、[CalendarRepository.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/calendar/CalendarRepository.java)、[MockLlmGateway.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/llm/MockLlmGateway.java) 与前端冲突弹窗调解面板。
4. **P1-2 RAG 思考链与可执行动作卡片**：新增 [QaActionDto.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/qa/QaActionDto.java)、[QaActionParser.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/qa/core/QaActionParser.java)；扩展 [QaAskResultDto.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/qa/QaAskResultDto.java)、[qa-v1.txt](file:///d:/Code/Other/OneTerm/backend/src/main/resources/prompts/qa-v1.txt)、[QaService.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/qa/QaService.java)、[qa/api.ts](file:///d:/Code/Other/OneTerm/frontend/src/features/qa/api.ts) 与 [qa/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/qa/index.tsx)。
5. **P1-3 可视化工坊 4 步安全门禁流水线**：细化 [VisualizeService.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/visualize/VisualizeService.java) 进度文案，在 [visualize/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/visualize/index.tsx) 新增流式与已完成态的 4 步安检状态条及自愈重试提示。
6. **待办归档与测试**：新增 [NATIONAL_TODO.md](file:///d:/Code/Other/OneTerm/docs/NATIONAL_TODO.md) 与 [ConflictResolutionTest.java](file:///d:/Code/Other/OneTerm/backend/src/test/java/com/oneterm/calendar/ConflictResolutionTest.java)；更新 [QaServiceIntegrationTest.java](file:///d:/Code/Other/OneTerm/backend/src/test/java/com/oneterm/qa/QaServiceIntegrationTest.java)（`asyncDispatch`）、[VisualizeServiceTest.java](file:///d:/Code/Other/OneTerm/backend/src/test/java/com/oneterm/visualize/VisualizeServiceTest.java)（虚拟线程异步断言）、[ReminderServiceTest.java](file:///d:/Code/Other/OneTerm/backend/src/test/java/com/oneterm/calendar/ReminderServiceTest.java) 与 [QaCoreTest.java](file:///d:/Code/Other/OneTerm/backend/src/test/java/com/oneterm/qa/QaCoreTest.java)。

### 三、自测验证结果
1. **后端测试**：全量 `mvn -B -f backend/pom.xml test` 中除新增 `VisualizeServiceTest.shouldReturnEmitterImmediatelyOnVirtualThread` 存在一处测试门闩早退竞态外其余 74 项全部通过（1 项 `assumeTrue` 跳过）；修复门闩为 `sendDone`/`sendError` 触发后重跑 `mvn -B -f backend/pom.xml test -Dtest=VisualizeServiceTest`，6/6 全部通过（合计 75 项测试通过/跳过、0 失败）。
2. **前端测试与构建**：`npm --prefix frontend test` 5/5 通过；`npm --prefix frontend run build`（`tsc -b && vite build`）零错误通过。
3. **纯净度扫描**：改动范围内未检出 Emoji、颜文字或 `FULL_OVERLAP` / `PARTIAL_OVERLAP` 英文枚举残留。

### 四、后续注意事项
- 按计划本次未执行 `git push` 或重打包 `OneTerm/` 交付目录；剩余事项见 [NATIONAL_TODO.md](file:///d:/Code/Other/OneTerm/docs/NATIONAL_TODO.md)。

---

## 2026-11-16 18:04 — 参赛交付体系整理、2K 演示视频录制与技术白皮书归档

### 一、改动原因
1. 对齐赛事 2.1 / 2.2 / 2.3 交付规范，生成覆盖「意图控制策略、架构设计与约束、5 组完整 Prompt 迭代链、可复现性论证」的 PDF 技术文档，以及无旁白、无音频轨的 2K（`2560×1440`）H.264 演示视频（含 ≥2 分钟 AI 协同过程复现与实机测试验证）。
2. 从真实研发对话历史中提炼并脱敏归档 `docs/prompts/08-conversation-history-snapshot.md`。
3. 合并消除嵌套重复目录 `OneTerm/OneTerm/` 及冗余打包产物，将 `OneTerm/` 重排为按 `1_代码仓库与演进记录`、`2_复现性声明与10分钟极速重现`、`3_演示视频与技术文档` 有序命名的交付结构。

### 二、核心变动范围
1. **新增/更新文档与视频资产**：
   - [OneTerm-项目技术文档.pdf](file:///d:/Code/Other/OneTerm/docs/OneTerm-项目技术文档.pdf)（14 页）
   - [OneTerm-演示视频-2K.mp4](file:///d:/Code/Other/OneTerm/docs/OneTerm-演示视频-2K.mp4)（`2560×1440`，`337.3s`，H.264 无音频轨）
   - [OneTerm-演示视频分镜与录制需求单.md](file:///d:/Code/Other/OneTerm/docs/OneTerm-演示视频分镜与录制需求单.md)
   - [08-conversation-history-snapshot.md](file:///d:/Code/Other/OneTerm/docs/prompts/08-conversation-history-snapshot.md)
2. **交付目录 `OneTerm/` 重组**：按 `1_`、`2_`、`3_` 三大板块归档并清理重复的 `OneTerm/OneTerm/`、`oneterm-backend-0.1.0-SNAPSHOT.jar`、`docs/6.作品介绍文档.*`、`docx/`、`logs/`（释放约 250 MB 冗余空间）。

### 三、自测验证结果
1. **视频校验**：`ffprobe` 验证 `2560×1440`、30fps、`h264`、0 音轨、时长 `337.3s`，抽检 4 帧画面均清晰完整。
2. **回归测试**：视频录制前实机执行 `mvn -f backend/pom.xml test`（70 项运行、0 失败、1 项 `assumeTrue` 安全跳过）与 `npm --prefix frontend test`（5/5 通过）。

### 四、后续注意事项
- 此前后台占用 `OneTerm/OneTerm/data/oneterm.db` 的旧 Java 进程已停止；如需重新启动体验，请直接运行 `OneTerm/2_复现性声明与10分钟极速重现/start.bat`。

---

## 2026-11-16 15:43 — 前端文案规范化清理与交互细节收尾

### 一、改动原因
1. 按项目交付要求，对前端全部用户可见文案执行去 Emoji、去机械化表达（去 AI 味）以及去除无关演示/内部技术词汇（如评审提示、RFC 5545 / VALARM 报文字样、安全沙箱参数名、检索算法标识、内部提示词版本等）。
2. 修复课表导入页面（`/extract`）三个主区块卡片动画不一致及部分页面标题下方保留多余副标题 `<p>` 的视觉问题。
3. 同步更新后端内置可视化模板与提示词约束，并对动态渲染 HTML 中的残余表情符号做前端兜底过滤。

### 二、核心变动范围
1. **前端文案与展示规范化**
   - [AppLayout.tsx](file:///d:/Code/Other/OneTerm/frontend/src/shared/components/AppLayout.tsx)：将 `Mock 模式` 调整为 `演示模式`，精简额度提示文字。
   - [ReminderCenter.tsx](file:///d:/Code/Other/OneTerm/frontend/src/shared/components/ReminderCenter.tsx)：移除提醒标签与桌面通知中的 Emoji，精简标题与操作引导文案。
   - [CalendarReminderBanner.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/components/CalendarReminderBanner.tsx) 与 [calendar/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/index.tsx)：移除标题下多余副标题、`🔔` 图标及 `RFC 5545 VALARM` 技术字样，统一标签页名称（「学期负载统计」「复习计划」）和按钮提示。
   - [QuickReminderTestModal.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/components/QuickReminderTestModal.tsx)：移除弹窗内无关演示标签、Emoji 与原始 `VALARM` 报文代码块预览，改为直观的中文提醒规则摘要。
   - [WeeklyCalendarView.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/components/WeeklyCalendarView.tsx) 与 [ReviewPathPanel.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/components/ReviewPathPanel.tsx)：统一日程详情与复习计划模块的自然中文表述，去除内部术语与副标题。
   - [extract/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/extract/index.tsx) 与 [sampleData.ts](file:///d:/Code/Other/OneTerm/frontend/src/features/extract/sampleData.ts)：统一 `/extract` 三大区块的 `animate-fade-slide-up` 入场/切换动画，移除提示词防注入标识与流式 JSON 原文预览开关，去除下拉选项英文枚举后缀。
   - [qa/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/qa/index.tsx) 与 [CitationCardList.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/qa/CitationCardList.tsx)：隐藏 `float32` / `BM25` / 相似度分值及 Token 明细等内部检索参数展示，保留自然参考来源定位功能。
   - [visualize/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/visualize/index.tsx)：移除沙箱参数标记与提示词版本号展示，新增 `stripEmojis` 过滤器以净化已存可视化 HTML 与标题。
   - [admin/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/admin/index.tsx) 与 [auth/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/auth/index.tsx)：清理测试占位账号名、Mock 提示与页面底部无关环境标识，移除标题下小字。
2. **后端模板与提示词约束**
   - [MockVisualizationPresets.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/llm/MockVisualizationPresets.java)：替换 TCP 三次握手预置动画中的圆圈数字与特殊箭头符号为标准 ASCII 字符。
   - [visualize-v1.txt](file:///d:/Code/Other/OneTerm/backend/src/main/resources/prompts/visualize-v1.txt)：在生成约束中明确禁止输出任何 Emoji 或颜文字。

### 三、自测验证结果
1. **源码文本扫描**：对 `frontend/src` 执行正则扫描，界面文本与组件属性中未再检出 Emoji 或评审/内部协议词汇。
2. **前端测试与构建**：执行 `npm --prefix frontend test`，[dateUtils.test.ts](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/dateUtils.test.ts) 共 5/5 项测试全部通过；执行 `npm --prefix frontend run build`（`tsc -b && vite build`）构建成功，无 TypeScript 或打包错误。
3. **后端构建与包同步**：将最新 `frontend/dist` 同步至 `backend/src/main/resources/static/` 后执行 `mvn -f backend/pom.xml package -DskipTests`，89 个 Java 源文件与 16 个测试源文件编译并生成可执行 JAR 成功。

### 四、后续注意事项
- 已将最新可执行包同步至 [OneTerm/oneterm.jar](file:///d:/Code/Other/OneTerm/OneTerm/oneterm.jar) 与 [OneTerm/OneTerm/oneterm.jar](file:///d:/Code/Other/OneTerm/OneTerm/OneTerm/oneterm.jar)，并同步源码至 [OneTerm/项目源代码](file:///d:/Code/Other/OneTerm/OneTerm/项目源代码)。
- 若历史上库表已存入包含 Emoji 的旧版可视化 HTML，前端 `stripEmojis` 会在渲染与代码预览阶段自动剔除；如需彻底净化数据库历史记录，可重建演示库或在前端重新生成对应知识点演示。

---

## 2026-11-16 16:15 — 更新 `OneTerm/OneTerm/` 发行目录、最新界面截图与 `demo.gif` 演示动图

### 一、改动原因
1. 修复此前截图中发现的两处残余文案与历史回答 Emoji 问题（[CalendarReminderBanner.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/components/CalendarReminderBanner.tsx) 中的 `即刻协调` / `提前15m响铃`，以及 [qa/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/qa/index.tsx) 中 `MarkdownAnswer` 对历史问答文本的 Emoji 过滤）。
2. 将最新打包的可执行 JAR 同步更新至 `OneTerm/` 与 `OneTerm/OneTerm/`（覆盖 `oneterm.jar` 与 `oneterm-backend-0.1.0-SNAPSHOT.jar`）。
3. 重新采集清洗后的全套桌面截图并合成 `demo.gif` 演示动图，同步更新项目根目录及各交付目录下的 `README.md`。

### 二、核心变动范围
1. **前端遗留细节收口**：[CalendarReminderBanner.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/components/CalendarReminderBanner.tsx)、[qa/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/qa/index.tsx)。
2. **发行包对齐**：同步更新 [OneTerm/oneterm.jar](file:///d:/Code/Other/OneTerm/OneTerm/oneterm.jar)、[OneTerm/oneterm-backend-0.1.0-SNAPSHOT.jar](file:///d:/Code/Other/OneTerm/OneTerm/oneterm-backend-0.1.0-SNAPSHOT.jar)、[OneTerm/OneTerm/oneterm.jar](file:///d:/Code/Other/OneTerm/OneTerm/OneTerm/oneterm.jar)、[OneTerm/OneTerm/oneterm-backend-0.1.0-SNAPSHOT.jar](file:///d:/Code/Other/OneTerm/OneTerm/OneTerm/oneterm-backend-0.1.0-SNAPSHOT.jar) 以及 [OneTerm/项目源代码](file:///d:/Code/Other/OneTerm/OneTerm/项目源代码)。
3. **截图与演示动图更新**：生成并同步 8 张最新界面截图（`calendar.png`、`reminders.png`、`quick-test.png`、`workload.png`、`review.png`、`extract.png`、`qa.png`、`visualize.png`）与 8 帧循环演示动图 `demo.gif` 至 `docs/screenshots/`、`OneTerm/docs/screenshots/`、`OneTerm/OneTerm/docs/screenshots/` 和 `OneTerm/项目源代码/docs/screenshots/`。
4. **文档同步更新**：[README.md](file:///d:/Code/Other/OneTerm/README.md)、[OneTerm/README.md](file:///d:/Code/Other/OneTerm/OneTerm/README.md)、[OneTerm/OneTerm/README.md](file:///d:/Code/Other/OneTerm/OneTerm/OneTerm/README.md)、[OneTerm/项目源代码/README.md](file:///d:/Code/Other/OneTerm/OneTerm/项目源代码/README.md)。

### 三、自测验证结果
1. **构建与单测**：执行 `npm --prefix frontend test`（5/5 通过）与 `npm --prefix frontend run build`（`tsc -b && vite build` 成功）；`mvn -f backend/pom.xml package -DskipTests` 打包成功。
2. **浏览器实机截图验收**：在 `http://localhost:8789`（任务 `task-4512`）逐页核对所采 8 张 PNG 截图及 `demo.gif`（1280x800，8 帧，约 1.07 MB），界面排版、图表、提醒面板、问答引用与可视化画布均无 Emoji 及多余小字。

### 四、后续注意事项
- `OneTerm/`、`OneTerm/OneTerm/` 与 `OneTerm/项目源代码/` 已全部保持文件一致。
- 后台演示服务继续在 `8789` 端口运行，可随时双击 `OneTerm/OneTerm/stop.bat` 关闭或使用 `OneTerm/OneTerm/start.bat` 重新启动。

---

## 2026-12-25 18:57 — 最终全量 Bug 排查与防御性安全漏洞加固

### 一、改动原因
按交付前最终安全与稳定性核查要求，对后端（认证/授权/CSRF/SSRF/沙箱/文件上传）与前端（跨账号缓存/会话失效/拖拽边界/Top Layer 提醒/弹窗竞争/内存泄漏）开展全链路排查，并在保留零配置评审体验前提下落地修复与回归测试。

### 二、核心变动范围
1. **后端安全加固（7 项）**
   - [SecurityConfig.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/auth/SecurityConfig.java)：新增 `ActiveUserStatusFilter` 实时核验账号启用状态与角色/额度变更（停用或降权后旧 Session 立即失效/刷新）；扩展 CSRF Cookie 检测至 `XSRF-TOKEN` / `ONETERM_SESSION` / `JSESSIONID`；补齐 `Referrer-Policy: strict-origin-when-cross-origin` 响应头。
   - [SecurityCurrentUserProvider.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/common/SecurityCurrentUserProvider.java)：`CurrentUser` Principal 分支同步回查数据库启用状态与最新角色/额度。
   - [AuthService.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/auth/AuthService.java)：登录建会话时若存在旧 `HttpSession`，调用 `changeSessionId()` 防护会话固定攻击。
   - [AdminService.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/admin/AdminService.java)：新增 `validateSafeBaseUrl` 校验模型节点 `baseUrl`，限制仅允许 `http`/`https` 并拦截云元数据与链路本地地址（保留 `localhost`/`127.0.0.1` 供本地部署）。
   - [RoutingLlmGateway.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/llm/RoutingLlmGateway.java)：`HttpClient` 显式配置 `followRedirects(HttpClient.Redirect.NEVER)` 防止携带 `Authorization` 头的重定向泄露。
   - [HtmlSandboxValidator.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/visualize/core/HtmlSandboxValidator.java)：新增 5 条沙箱纵深拦截规则（`META_REFRESH`、`BASE_TAG`、`WINDOW_OPEN`、`PARENT_NAVIGATION`、`EXTERNAL_FORM_ACTION`）。
   - [ExtractService.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/extract/service/ExtractService.java)：新增 `validateImageMagicBytes` 图片魔数校验（PNG/JPEG/WebP），拦截伪造后缀的非图片上传。
   - [WebSpaAndDocsConfig.java](file:///d:/Code/Other/OneTerm/backend/src/main/java/com/oneterm/common/WebSpaAndDocsConfig.java)：为 `/samples/**` 增加开发态与打包态双路径静态资源映射。
2. **前端 Bug 与资源泄漏修复（6 项）**
   - [CommandPaletteModal.tsx](file:///d:/Code/Other/OneTerm/frontend/src/shared/components/CommandPaletteModal.tsx) 与 [ContextCommandMenu.tsx](file:///d:/Code/Other/OneTerm/frontend/src/shared/components/ContextCommandMenu.tsx)：未登录禁止 `Ctrl+K` 唤醒命令面板，退出/会话失效自动关闭菜单并清空上一账号日程快照。
   - [useAppStore.ts](file:///d:/Code/Other/OneTerm/frontend/src/shared/store/useAppStore.ts)、[AppLayout.tsx](file:///d:/Code/Other/OneTerm/frontend/src/shared/components/AppLayout.tsx) 与 [App.tsx](file:///d:/Code/Other/OneTerm/frontend/src/App.tsx)：401/403 自动清空用户并跳转 `/login`；退出登录清理命令面板/高亮事件/待办动作；补齐 `*` 未知路由重定向兜底。
   - [dateUtils.ts](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/dateUtils.ts) 与 [calendar/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/calendar/index.tsx)：新增 `daysBetween`，拖拽跨午夜或多日日程改期时保留原始天数跨度。
   - [ToastHost.tsx](file:///d:/Code/Other/OneTerm/frontend/src/shared/components/ToastHost.tsx)：`useEffect` 依赖纳入 `latestToastId`，避免列表满额或模态框开启期间新轻提醒未能重升 Top Layer。
   - [Modal.tsx](file:///d:/Code/Other/OneTerm/frontend/src/shared/components/Modal.tsx)：`handleMouseDown` 排除 `[data-custom-select-menu="true"]`，规避降级 Portal 模式下点击下拉选项误关父弹窗。
   - [extract/index.tsx](file:///d:/Code/Other/OneTerm/frontend/src/features/extract/index.tsx)：统一经 `updateImagePreview` 管理本地上传图片 Blob URL，替换或卸载时调用 `URL.revokeObjectURL` 防止内存泄漏。
3. **回归安全测试**
   - [AuthAndSecurityTest.java](file:///d:/Code/Other/OneTerm/backend/src/test/java/com/oneterm/auth/AuthAndSecurityTest.java)：新增 5 项安全测试（停用旧 Session 即时拦截、登录会话 ID 轮换、仅携 `ONETERM_SESSION` 缺 CSRF 头返回 403、SSRF 协议/元数据 IP 拒绝、伪造 `.png` 魔数拦截）。
   - [AiEvaluationBenchmarkTest.java](file:///d:/Code/Other/OneTerm/backend/src/test/java/com/oneterm/benchmark/AiEvaluationBenchmarkTest.java)：扩展至 19 类恶意 HTML 载荷拦截基准验证。

### 三、自测验证结果
1. **后端测试**：`mvn -B -f backend/pom.xml test` → 85 项运行，0 失败，0 错误，1 项跳过（`assumeTrue`）；`AuthAndSecurityTest` 10/10 通过；沙箱基准 `html_blocked=19/19 (100.0%)`、`topic_blocked=4/4 (100.0%)`、`valid_presets=2/2 (100.0%)`；200 事件日历与排期基准 `total_ms=30.73`。
2. **前端测试与构建**：`npm --prefix frontend test` 5/5 通过；`npm --prefix frontend run build` 通过（0 错误）。
3. **纯净度复查**：`frontend/src` 与 `backend/src` 扫描 Emoji = 0，`frontend/src` 原生 `<select>` = 0。
4. **实机复测（`http://localhost:8789`，新 daemon `task-938` PID 30300）**：
   - 安全响应头含 `X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy: strict-origin-when-cross-origin`；
   - 7 个受保护接口未登录均返回 `401`；
   - `curl.exe` 携 `ONETERM_SESSION` 或 `XSRF-TOKEN` Cookie 且无 `X-XSRF-TOKEN` 请求头 POST `/api/events` 均返回 `403`；
   - `/samples/notice-exam-schedule.png` 返回 `200 (image/png)`，`/samples/..%2Fapplication.yml` 返回 `400`。

### 四、后续注意事项
- 生产/非演示环境部署时，须显式设置独立高强度 `ONETERM_SECRET_KEY`，修改默认管理员账号与密码（`ONETERM_ADMIN_USERNAME` / `ONETERM_ADMIN_PASSWORD`），并结合反代层配置 HTTPS 与 Cookie `Secure` 标志。
- 本次未重新打包 `OneTerm/` 独立发行目录，如需同步发布包请确认后再执行打包与拷贝。

---

## 2026-12-25 20:16 — 全量文档、实机截图、CI 配置与作品介绍 PDF 更新（未重录视频）

### 一、改动原因
按最新交付需求，在保持演示视频（`3.1_OneTerm-演示视频-2K.mp4`）与对应分镜需求单不重录的前提下，将项目文档、实机截图、`demo.gif`、CI 配置、`.env.example` 与 `OneTerm-作品介绍文档.pdf` 全面同步至 `2026-12-25` 最新代码与安全加固状态。

### 二、核心变动范围
1. **实机截图与动图重采**：在 `http://localhost:8789/`（`1440x900`）采集最新 10 张高清截图（含新增 `conflict-resolve.png`、`command-palette.png`，及展示 4 步检索推理时间轴的 `qa.png` 与 4 步安全门禁的 `visualize.png`），重建 `docs/screenshots/demo.gif`（10 帧，1.75 MB）；临时问答测试记录 `id=3` 已删除还原。
2. **仓库文档与工程配置**：
   - 更新 [README.md](file:///d:/Code/Other/OneTerm/README.md)（补齐 `git clone`、依赖版本表、`.env.example` 速查表、190 条全学期数据集、85+5 测试与 10 张新截图）；
   - 更新 [EVALUATION_BENCHMARK.md](file:///d:/Code/Other/OneTerm/docs/EVALUATION_BENCHMARK.md)（19/19 沙箱拦截、RAG 消融与压测最新耗时、`AuthAndSecurityTest` 10/10）；
   - 更新 [ACCEPTANCE_REPORT.md](file:///d:/Code/Other/OneTerm/docs/ACCEPTANCE_REPORT.md) 与 [NATIONAL_TODO.md](file:///d:/Code/Other/OneTerm/docs/NATIONAL_TODO.md)；
   - 补充 [08-conversation-history-snapshot.md](file:///d:/Code/Other/OneTerm/docs/prompts/08-conversation-history-snapshot.md) 对话链 6~7，并清除原标题中 `★` 符号；
   - 更新 [.github/workflows/ci.yml](file:///d:/Code/Other/OneTerm/.github/workflows/ci.yml)（新增 `npm test`）与 [.env.example](file:///d:/Code/Other/OneTerm/.env.example)（补充 DeepSeek 图像理解参数说明）。
3. **作品介绍 PDF 重构**：重构并导出 16 页 A4 排版 [OneTerm-作品介绍文档.pdf](file:///d:/Code/Other/OneTerm/docs/OneTerm-作品介绍文档.pdf)（含封面、目录、架构与 SSE 虚拟线程 SVG 图、意图控制策略、评测基准、纵深安全矩阵、10 张全新截图与演进声明），同步至 `OneTerm/3_演示视频与技术文档/3.2_OneTerm-作品介绍文档.pdf` 与 `OneTerm/1_代码仓库与演进记录/1.3_完整项目源代码/docs/OneTerm-作品介绍文档.pdf`（三份 MD5 一致：`77B86E28F45C1FA7DD9CBEFE09DFCE4B`）。
4. **交付目录文档同步**：更新 `OneTerm/1_代码仓库与演进记录/1.1_代码仓库地址与Git提交日志.md` 顶部同步说明、`OneTerm/1_代码仓库与演进记录/1.2_AI对话历史与Prompt快照/08-conversation-history-snapshot.md`、`OneTerm/2_复现性声明与10分钟极速重现/README.md` 及对应 `.env.example` / `docs/screenshots/`；`3.1_OneTerm-演示视频-2K.mp4` 保持原样未改动。

### 三、自测验证结果
1. **PDF 校验**：16 页（<= 30 页），2,897,208 B，三处路径 MD5 完全一致；抽检封面、架构、意图控制、安全回归、原创演进页无截断或叠字。
2. **纯净度与状态检查**：全部更新文档零 Emoji/符号、零敏感密钥、零编程工具名；`SHOTS_DOCS=SHOTS_DELIV2=SHOTS_DELIV13=11`（10 张 PNG + `demo.gif`）；`localhost:8789` 返回 `200`，无残留调试 Edge 进程。

### 四、后续注意事项
- 本次未重录演示视频（`3.1_OneTerm-演示视频-2K.mp4`），也未重新打包 `OneTerm/2_复现性声明与10分钟极速重现/oneterm.jar`、`1.3_完整项目源代码` 业务源码与 `OneTerm/OneTerm.zip`；若需更新最终可执行发行包与提交压缩包，需另行打包同步。

---

## 2026-12-25 20:40 — 清理旧视频/旧包/旧分镜单并写入干净交付数据库

### 一、改动原因
按最终确认结果，删除旧版 2K 演示视频、旧版 `OneTerm.zip`、旧版分镜需求单以及两处旧版 SQLite `-wal`/`-shm` 日志文件，并写入干净无 WAL 的全学期示例数据库快照；`OneTerm.zip` 留待新视频录制完成后统一打包。

### 二、核心变动范围
1. **已删除文件（9 项）**：两处旧视频 `OneTerm-演示视频-2K.mp4`、`OneTerm/OneTerm.zip`、两处旧 `data/oneterm.db-wal`/`-shm` 共 4 项，以及两处 `OneTerm-演示视频分镜与录制需求单.md`。
2. **干净库覆盖与校验**：将 `oneterm_clean.db`（`405,504 B`，`journal_mode=DELETE`）覆盖写入 `OneTerm/2_复现性声明与10分钟极速重现/data/oneterm.db` 与 `OneTerm/1_代码仓库与演进记录/1.3_完整项目源代码/data/oneterm.db`（`users=1, events=190, chunks=190, review_topics=16, visualizations=3, llm_config=0`）。
3. **文档与远端同步**：更新 `OneTerm/2_复现性声明与10分钟极速重现/README.md`，提交清理变更并推送 `origin/main`，同步刷新 `1.1_代码仓库地址与Git提交日志.md` 与 `1.3_完整项目源代码/WORKLOG.md`。

---

## 2026-12-25 21:14 — 参照 XCWeb 文档矩阵补齐 OneTerm 全套项目文档、HTML/MD/PDF 三件套与 12 张完整截图

### 一、改动原因
参照 `D:\Code\Other\XCWeb\XCWeb\` 的文档矩阵规范，补齐 `API_CONTRACT.md`、`OneTerm技术文档.md`、`OneTerm-演示视频讲解脚本.md`、`比赛提交清单与自查表.md`、`作品介绍文档.md` 与离线相对路径版 `作品介绍文档.html`，补采 `login.png` 与 `admin.png` 并重建 12 帧 `demo.gif`，由 `作品介绍文档.html` 同源导出统一 PDF 同步至全部交付目录（暂不打包 `OneTerm.zip`，不创建视频）。

### 二、核心变动范围
1. **补采截图**：新增 `docs/screenshots/login.png` 与 `docs/screenshots/admin.png`（接口密钥脱敏展示 `****de94`），重建 12 帧 `docs/screenshots/demo.gif`。
2. **新增 6 份标准文档**：`docs/API_CONTRACT.md`、`docs/OneTerm技术文档.md`、`docs/OneTerm-演示视频讲解脚本.md`、`docs/作品介绍文档.md`、`docs/作品介绍文档.html`（全部配图采用相对路径 `screenshots/*.png`）、`docs/比赛提交清单与自查表.md`。
3. **统一 PDF 导出与全目录同步**：由 `docs/作品介绍文档.html` 导出 `docs/OneTerm-作品介绍文档.pdf`，字节一致同步至 `3.2_OneTerm-作品介绍文档.pdf`、`3.3_工程契约与参考附件/作品介绍文档.pdf` 与 `1.3_完整项目源代码/docs/OneTerm-作品介绍文档.pdf`；完整同步 `3.3_工程契约与参考附件/`、`2_复现性声明与10分钟极速重现/docs/screenshots/`、`1.3_完整项目源代码/docs/` 与两份 `README.md`。

---

## 2026-12-25 23:06 — 新增登录页自助注册功能、同步全套文档/PDF 并重新打包交付包

### 一、改动原因
响应用户反馈（登录页缺少注册新账号入口），补齐带完整安全校验的自助注册接口与双模式登录/注册界面，同步更新全量接口契约、验收报告、作品介绍文档、PDF 与 `OneTerm/` 交付包并重新压缩 `OneTerm/OneTerm.zip`。

### 二、核心变动范围
1. **后端认证与安全**：`AuthDtos.java` 新增 `RegisterRequest`；`AuthController.java` 新增 `POST /api/auth/register`（`201 Created`）；`SecurityConfig.java` 放行公开访问与 CSRF 注册入口；`AuthService.java` 校验用户名格式（2-32 位中英文/数字/`_.-`）、禁止保留名 `admin`、校验密码强度（8-64 位含字母+数字）、大小写不敏感查重（`409 CONFLICT`）及异常兜底、强制最小权限 `USER` 与 `100,000` 每日额度，并复用 `establishSession` 执行 `changeSessionId()` 防会话固定。
2. **前端登录/注册门户**：`frontend/src/features/auth/index.tsx` 新增「账号登录 / 注册新账号」分段切换、`autocomplete="username"` / `"new-password"`、`spellcheck="false"`、`Eye`/`EyeOff` 显隐开关及表单上方规则提示；`frontend/src/index.css` 补充 `.auth-field-input:user-invalid` 交互后校验反馈。
3. **回归测试与文档同步**：`AuthAndSecurityTest.java` 新增 3 项注册安全测试（升至 `13/13`）；同步更新 `README.md`、`docs/API_CONTRACT.md`、`docs/api/openapi.yaml`、`docs/ACCEPTANCE_REPORT.md`、`docs/OneTerm技术文档.md`、`docs/作品介绍文档.md`、`docs/作品介绍文档.html`、`docs/OneTerm-演示视频讲解脚本.md`、`docs/比赛提交清单与自查表.md`，重拍 `login.png` 并重建 `demo.gif` 及同源 PDF。

### 三、自测验证结果
1. **前端验证**：`vitest` `5/5` 通过；`tsc -b && vite build` 零错误。
2. **后端验证**：`mvn -B -f backend/pom.xml test` 输出 `Tests run: 88, Failures: 0, Errors: 0, Skipped: 1`（`AuthAndSecurityTest 13/13`、`AiEvaluationBenchmarkTest 4/4`）；新打包 `oneterm-backend-0.1.0-SNAPSHOT.jar`（`65,185,674 B`）。
3. **实机冒烟**：使用发行包内置 `jre/` 启动新 JAR 监听 `8789` 端口（`2.272 s` 就绪）；实测 `POST /api/auth/register`（`201`，`USER`，`100000`）、`GET /api/auth/me`（`200`）、`GET /api/admin/users`（`403`）、`GET /api/events`（`200`，空隔离）通过，测试用户已即时清理。
