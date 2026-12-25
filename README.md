# 一学期 OneTerm

> **一学期，一张图 —— 面向在校大学生的智能教务日程整合与考前复习规划系统**

**开源仓库**：`https://github.com/gyb0619/OneTerm`（`main` 分支，**68 次**细粒度 Git 提交）  
**体验账号**：`示例信息` / `Demo@123456`（`ADMIN`，登录页已默认预填；同时支持「注册新账号」自助创建独立普通空间）  
**零配置特性**：无外部 API Key 或设置 `ONETERM_MOCK=true` 时自动降级内置 `MockLlmGateway`，断网可跑通全流程  

---

## 目录

1. [一、项目详情及使用方式](#一项目详情及使用方式)
2. [二、项目的亮点](#二项目的亮点)
3. [三、AI 测试技术落地使用情况概述](#三ai-测试技术落地使用情况概述)
4. [四、项目中涉及的关键技术](#四项目中涉及的关键技术)
5. [五、项目相关的图片/照片](#五项目相关的图片照片)
6. [六、项目之前是否发表过或获奖说明](#六项目之前是否发表过或获奖说明)
7. [七、项目原创性与演进说明](#七项目原创性与演进说明)

---

## 一、项目详情及使用方式

### 1.1 项目背景与功能闭环

在校大学生的学习日程高度分散在教务系统周次 Excel 课表、班级群与课程平台通知截图/文本、实验与大作业截止时间（DDL）以及考前复习考点四类异构渠道中，人工整理极易出现错记考场、遗漏截止、隐藏冲突无预警和复习挤压问题。

**一学期 OneTerm** 坚持 **「AI 处理非结构化语义，确定性算法守住计算与安全底线」** 的设计理念，打通从多源导入、冲突检测与调解、考前复习排期、推理问答、安全沙箱可视化工坊到海报与手机日历导出的完整工程闭环：

| 编号 | 模块与路由 | 核心功能说明 |
| :--- | :--- | :--- |
| **F1** | 账号认证、自助注册与租户隔离（`/login`） | 支持预填体验账号一键登录与 **「注册新账号」双模式切换**（`POST /api/auth/register`，校验用户名格式、禁用保留名 `admin`、8-64 位含字母与数字密码强度及大小写不敏感唯一性，强制最小权限 `USER` 与 `100,000` 每日额度）；BCrypt 散列、连续失败 5 次锁号 10 分钟（HTTP `423`）、实时停用/降权拦截、登录与注册轮换会话 ID、CSRF 双重 Cookie 核验。 |
| **F2** | 多模态导入与防注入抽取（`/extract`） | 支持周次 `.xls/.xlsx` 课表展开、`.txt`、粘贴文本及 PNG/JPEG/WebP 魔数校验图片；自动联动 DeepSeek 图像理解（`deepseek-flash`），提供原图与识别文本并排对照放大灯箱与防提示词注入测试样本；虚拟线程 SSE 流式抽取结构化事件并支持 JSON 失败单次重试。 |
| **F3** | 周视图日历、冲突智能调解与负载分析（`/calendar`） | 左闭右开 `[start, end)` 纯算法核检测重叠冲突；`ConflictFreeSlotFinder` 计算零重叠空闲候选时段并生成请假协调文案，支持一键应用改期并同步更新 RAG 切片；周课表卡片支持拖拽改期（保留跨午夜/多日跨度）与 ECharts 加权热力图（考试 5 / 作业截止 3 / 课程 2 / 活动通知 1）。 |
| **F4** | 推理思考链 RAG 教务问答（`/qa`） | 本地 SQLite `float32` BLOB 余弦检索与 Okapi BM25 降级双路策略，动态注入 `Asia/Shanghai` 基准时间防跨周错位；流式展开 4 步「检索与推理过程」时间轴、实时动态快捷提问、引用卡片跳回日历与需用户确认的可执行日程动作卡片。 |
| **F5** | 全学科安全沙箱可视化工坊（`/visualize`） | 支持高校全学科课程知识点（算法与数据结构、计算机网络、数值分析与优化、机器学习与深度学习、编译原理、分布式系统、信息安全、数据库及通用理工科概念），保留提示词注入与非学术菜谱闲聊拦截；流式输出显式放宽 `max_tokens: 8192` 并附精简提示与截断感知重试；后端校验 19 条零外链/安全规则与 100KB 上限，前端置于无 `allow-same-origin` 的 `sandbox="allow-scripts"` iframe 隔离渲染。 |
| **F6** | 考前复习倒排与多端导出（`/calendar`） | 单科核心考点智能提炼、避冲倒排排期与逾期未完成任务一键顺延重排；离线 Canvas 导出「一学期，一张图」高清长图 PNG；内嵌多级 `VALARM` 闹钟且经转义防注入的标准 RFC 5545 `.ics` 手机日历导出。 |
| **F7** | 智能提醒面板与双端桌面通知 | 顶栏提醒抽屉支持忽略、稍后 1 小时与自定义提前量；「快速测试提醒」弹窗实测网页强提醒浮层与带 `Date.now()` 唯一 `tag` 防折叠的桌面系统通知。 |
| **F8** | 大模型双支持路由与管理后台（`/admin`） | 支持系统环境变量直连与数据库 AES-256-GCM 加密配置双模式（按尾号脱敏展示），内置 `baseUrl` SSRF 防护与禁随重定向；支持用户启停、密码重置解锁、每日 Token 额度管理与调用日志审计。 |

### 1.2 系统总体架构

```text
+---------------------------------------------------------------------------------+
|            Browser Client (React 18.3 + TypeScript + Vite 6 + ECharts)          |
|  - /login      : 极简双模式门户（预填体验登录 / 自助注册新账号）                |
|  - /calendar   : 周课表拖拽 / 冲突智能调解 / ECharts 热力图 / 复习顺延 / 海报   |
|  - /extract    : 周次课表展开 / DeepSeek 图像理解对照灯箱 / 防注入样本测试      |
|  - /qa         : 动态快捷提问 / 4步推理思考链 / 原文引用跳转 / 动作卡片         |
|  - /visualize  : 全学科课程可视化 / 4步安全门禁条 / allow-scripts 无同源沙箱    |
|  - /admin      : 双支持模型配置(脱敏尾号) / 账号与每日额度 / Token 调用审计     |
|  - 统一顶层组件 : Modal(<dialog>) / ToastHost(popover) / CustomSelect / Ctrl+K  |
+----------------------------------------+----------------------------------------+
                                         | REST / SSE (Session + X-XSRF-TOKEN)
                                         v
+---------------------------------------------------------------------------------+
|              Spring Boot 4.1.1 Access & Security Layer (Java 21)                |
|  - SecurityConfig & ActiveUserStatusFilter : 实时停用/降权拦截 + CSRF + 安全头  |
|  - AuthService / AdminService              : BCrypt / 会话ID轮换 / SSRF防护     |
|  - SseAsyncConfig                          : Java 21 虚拟线程异步 SSE 推流      |
|  - core 纯算法核 (零 Spring 依赖)          : ConflictDetector / SlotFinder /    |
|                                              Workload / Scheduler / IcsExporter |
|  - HtmlSandboxValidator (19规则 + 注入/非学术防线) + 图片魔数校验 + AES-256-GCM |
|  - SQLite WAL (oneterm.db)                 : Flyway V1~V3 + float32 BLOB 向量   |
+----------------------------------------+----------------------------------------+
                                         | 用户偏好 > DB启用 > 环境变量 > Mock降级
                                         v
+---------------------------------------------------------------------------------+
|   上游模型路由：DeepSeek (对话 + deepseek-flash 视觉理解) / OpenAI 协议兼容 / |
|                 无外部 Key 或 ONETERM_MOCK=true 自动无缝降级 MockLlmGateway     |
+---------------------------------------------------------------------------------+
```

### 1.3 角色权限与租户隔离矩阵

| 角色 | 鉴权方式 | 默认每日额度（`Asia/Shanghai` 0 点重置） | 数据隔离边界与权限 |
| :--- | :--- | :--- | :--- |
| **普通用户 (`USER`)** | Session Cookie + `XSRF-TOKEN` | `100,000 Tokens/天` | 全业务表强制 `WHERE user_id = ?`，跨租户越权返回 `404`；可自助注册，可操作全部学习功能与切换已启用偏好模型。 |
| **管理员 (`ADMIN`)** | Session Cookie + `XSRF-TOKEN` + `ROLE_ADMIN` | `100,000 Tokens/天` | 除个人学习空间外，拥有 `/api/admin/**` 用户管理、模型加密配置与全站 Token 审计日志权限。 |

### 1.4 10 分钟极速复现指南与使用方式

#### 方式一：Windows 独立发行包零配置启动（推荐，约 30 秒就绪）
发行包位于本地交付目录 `./OneTerm/2_复现性声明与10分钟极速重现/`（内置 `jlink` 裁剪精简 JRE、最新可执行 `oneterm.jar` 与干净无 WAL 的 190 条全学期示例库）：
1. 双击 **`start.bat`**（自动调用同目录 `jre/bin/java.exe`，监听 `8789` 端口并打开 `http://localhost:8789/`）；
2. 停止服务双击 **`stop.bat`**；交互管理与重置示例数据双击 **`launch.bat`**；
3. 命令行等价启动：
   ```powershell
   cd OneTerm/2_复现性声明与10分钟极速重现
   .\jre\bin\java.exe -Dfile.encoding=UTF-8 -jar oneterm.jar
   ```

#### 方式二：源码编译与运行（需 Java 21、Maven 3.9+、Node.js 20+）
```powershell
git clone https://github.com/gyb0619/OneTerm.git
cd OneTerm

# 1. 前端依赖安装、单元测试与生产构建
cd frontend
npm ci
npm test
npm run build
cd ..

# 2. 同步前端静态产物至后端资源目录并运行后端全量测试
Copy-Item -Path frontend\dist\* -Destination backend\src\main\resources\static\ -Recurse -Force
mvn -B -f backend/pom.xml test

# 3. 从项目根目录启动服务（确保 SQLite 相对路径 ./data/oneterm.db 正确）
mvn -f backend/pom.xml spring-boot:run
```
启动后访问 `http://localhost:8789/`（离线 OpenAPI 调试台：`http://localhost:8789/swagger-ui/index.html`）。

#### 方式三：Docker Compose 一键容器化部署
```bash
cp .env.example .env
docker compose up --build -d
```
Nginx 已针对 `/api/extract/stream`、`/api/qa/ask/stream`、`/api/visualize/generate/stream` 配置 `proxy_buffering off` 与长连接超时。

### 1.5 核心依赖清单与环境变量模板速查

| 分层 | 组件 / 依赖 | 版本 | 用途 |
| :--- | :--- | :--- | :--- |
| 后端运行时 | OpenJDK + Virtual Threads | `21` | LTS 运行环境与真异步 SSE 推流 |
| 后端框架 | Spring Boot | `4.1.1` | Web MVC、JDBC、Security、Validation、Flyway |
| 持久化与解析 | SQLite (`sqlite-jdbc`) + Flyway + Apache POI | WAL / V1~V3 / `5.4.0` | 单文件零运维数据库、向量存储、`.xls/.xlsx` 解析 |
| 前端核心 | React / React DOM / React Router | `18.3.1` / `6.28.0` | SPA 组件化与路由级懒加载分包 |
| 构建与测试 | TypeScript / Vite / Vitest | `~5.6.2` / `^6.0.5` / `^5.1.0` | 静态类型检查、构建与单元测试 |
| 样式与可视化 | Tailwind CSS / Zustand / ECharts / `react-markdown` | `3.4` / `5.0` / `5.6` / `10.1` | 响应式布局、状态管理、热力图与 Markdown 渲染 |

复制项目根目录 [`.env.example`](.env.example) 为 `.env` 按需配置：

| 环境变量 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `SERVER_PORT` | `8789` | 服务监听端口 |
| `ONETERM_MOCK` | `false` | 设为 `true` 时强制走内置 Mock 网关 |
| `DEEPSEEK_API` / `DEEPSEEK_API_KEY` | 空 | 配置后自动直连 DeepSeek 对话与 `deepseek-flash` 视觉理解 |
| `DEEPSEEK_BASE_URL` / `DEEPSEEK_MODEL` | `https://api.deepseek.com` / `deepseek-chat` | DeepSeek 对话端点与模型标识 |
| `DEEPSEEK_VISION_BASE_URL` / `DEEPSEEK_VISION_MODEL` | `https://api.deepseek.com` / `deepseek-flash` | DeepSeek 图像理解端点与模型标识 |
| `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `OPENAI_MODEL` | 空 / 官方 / `gpt-4o-mini` | 兼容 OpenAI 协议的其他厂商接口 |
| `VISION_API_KEY` / `EMBEDDING_API_KEY` | 空 | 可选的独立识图与向量模型密钥 |
| `ONETERM_SECRET_KEY` | 开发默认值 | AES-256-GCM 加密主密钥（公网生产环境务必替换为强密钥） |
| `ONETERM_ADMIN_USERNAME` / `ONETERM_ADMIN_PASSWORD` | `示例信息` / `Demo@123456` | 首次启动自动创建的管理员凭据 |
| `ONETERM_DB_PATH` | `./data/oneterm.db` | SQLite 数据库文件路径 |

> **大模型四级调度优先级**：用户显式偏好模型 > 管理后台启用库表模型（AES-256-GCM 加密） > 宿主环境变量模型 > 内置 `MockLlmGateway` 降级。

---

## 二、项目的亮点

1. **确定性纯算法核 + Java 21 虚拟线程真异步 SSE**：冲突检测（左闭右开 `[start, end)`）、负载热力图加权、考前倒排与 JSON 清洗全部下沉零 Spring 依赖的 `core` 包，杜绝大模型“手算”幻觉；三大 SSE 流式端点运行在虚拟线程执行器上，告别阻塞 Servlet 线程池。
2. **AI 冲突智能调解与一键应用**：`ConflictFreeSlotFinder` 按事件优先级搜索零重叠空闲候选时段并生成礼貌的请假/调课协调说明，一键应用后自动同步更新 RAG 原文切片；周课表拖拽改期保留跨午夜/多日跨度。
3. **RAG 4 步推理思考链与可执行动作卡片**：回答流实时展开 4 步检索推理时间轴，结合当日日期动态生成实时快捷提问，附原文引用卡片跳回日历与需用户确认的可执行日程动作卡片。
4. **DeepSeek 图像理解对照灯箱与防提示词注入演示**：自动复用 `DEEPSEEK_API` 解析通知截图，支持原图与识别文本并排对照与放大灯箱；内置显式提示词注入测试样本，配合 XML 数据边界直观验证防注入隔离。
5. **全学科 19 规则安全沙箱可视化工坊与防截断自愈**：支持高校全学科课程知识点（含注入与非学术黑名单拦截），显式配置 `max_tokens: 8192` 与精简提示词防止长 HTML 中途截断，校验失败自动带错因/截断感知重试一次；后端拦截 19 条违禁外链/跳转规则并限制体积 `<= 100KB`，前端 `sandbox="allow-scripts"` 无同源隔离渲染并展示 4 步安全门禁条。
6. **离线高清学期海报 + `Ctrl+K` / 右键快捷指令**：`posterExporter.ts` 离线 Canvas 导出「一学期，一张图」长图 PNG；全局 `Ctrl+K` 命令搜索面板与智能放行文本选区的右键快捷菜单大幅提升操作效率。
7. **全链路 Token 知情同意与 Top-Layer 一致交互**：所有模型调用前弹出透明确认框，勾选免确认后于右上角 `popover="manual"` 轻提醒展示实际消耗；全站统一 `CustomSelect`（替换全部原生 `<select>`）与原生 `<dialog>` 模态框，极简双模式登录/注册卡片高度对齐、零多余冗余文案。
8. **双端提醒闭环与意图控制工程化**：聚合顶栏提醒抽屉（忽略/延后/提前量）、带 `Date.now()` 唯一 `tag` 防 Windows 静默折叠的桌面通知与多级 `VALARM` `.ics` 导出；研发全程采用**四重上下文锚定（PRD / CONVENTIONS / OpenAPI / Flyway）+ 三阶段双门禁 + 五子代理目录隔离**控制 AI 协同边界（详见 [`docs/prompts/`](docs/prompts/)）。

---

## 三、AI 测试技术落地使用情况概述

项目在研发与冲刺阶段持续采用 **「单元测试 + 安全集成测试 + 离线 AI 评测基准 + CI 持续验证」** 组合防线，所有代码均经过自动化测试与实机复测：

### 3.1 全生命周期自动化测试最新实测

| 测试层级 | 执行命令 / 测试类 | 实测结果 | 说明 |
| :--- | :--- | :--- | :--- |
| **后端全量测试** | `mvn -B -f backend/pom.xml test` | **89 项运行，0 失败，0 错误，1 跳过** | `BUILD SUCCESS`（`TimetableWeekParserTest` 使用 `assumeTrue` 防脆跳过） |
| **防御性安全回归** | `AuthAndSecurityTest` | **13 / 13 通过** | 覆盖 401/403、5 次锁号 423、停用旧 Session 即刻失效、登录/注册 ID 轮换、自助注册 `201` 与最小权限、重名 `409`/保留名/弱密码 `400`、CSRF Cookie 校验、SSRF 拦截、图片魔数校验 |
| **可视化沙箱与服务** | `HtmlSandboxValidatorTest` / `VisualizeServiceTest` | **17 / 17 · 7 / 7 通过** | 覆盖预置放行、代码块剥离、100KB 上限、外链拦截、通用专业课考点放行与流式入库、自动重试、虚拟线程非阻塞返回 |
| **前端单元测试** | `npm --prefix frontend test` | **8 / 8 通过** | `dateUtils.test.ts`（5 项）+ `useSseStream.test.ts`（3 项 SSE/JSON 错误体还原） |
| **前端构建与 CI** | `npm --prefix frontend run build` / `.github/workflows/ci.yml` | **0 错误** | `tsc -b && vite build` 生产分包，GitHub Actions 持续执行前后端测试与构建 |

### 3.2 离线 AI 自动化评测基准（`AiEvaluationBenchmarkTest` 4/4）

详见 [`docs/EVALUATION_BENCHMARK.md`](docs/EVALUATION_BENCHMARK.md) 与 [`docs/ACCEPTANCE_REPORT.md`](docs/ACCEPTANCE_REPORT.md)：

| 评测维度 | 样本规模 | 实测结果 | 工程结论 |
| :--- | :--- | :--- | :--- |
| 恶意 HTML 载荷拦截率 | 19 类攻击 | **19 / 19 (100.0%)** | 拦截外链、协议相对 URL、`fetch/XHR/WS/ES/Beacon`、`iframe`、`meta refresh`、`base`、`window.open`、`top/parent.location`、`form action` 与超 100KB 载荷 |
| 提示词注入主题拦截率 | 4 类注入 | **4 / 4 (100.0%)** | 拦截中英文越权指令、`<script>` 与套取系统提示词 |
| 合法预置可视化放行率 | 2 个预置 | **2 / 2 (100.0%)** | 冒泡排序、TCP 三次握手均含滑块与按钮 |
| JSON 抽取容错 / 非法拦截 | 3 合法 / 4 非法 | **3/3 · 4/4 (100.0%)** | 兼容代码块包裹与前后缀；拒收缺 `sourceText`、时间倒挂与损坏 JSON |
| RAG 检索消融（10 组问句） | BM25 vs 64 维向量 | **Recall@3 均 100.0%** | BM25 Recall@1 **100%**（`0.937 ms/query`）；向量延迟 **`0.154 ms/query`** |
| 全学期合成压测 | 200 事件 / 16 考点 / 137 天 | **`30.73 ms`** | 精确检出 1 处冲突（0 误报），避冲 **`16/16`**、早于考试日 **`16/16`** |

### 3.3 典型 AI 协同根因溯源与修复实录

1. **可视化工坊合法专业课 400、SSE 错误体被吞与长 HTML 截断三根因修复**（`64ce2b2`）：放开过窄静态词表新增 `COURSE_CONCEPT` 与非学术黑名单、新增 `parseSseErrorPayload` 还原 SSE `event: error` 真实提示，并对 `visualize` 显式配置 `max_tokens: 8192` 与截断感知重试（实测 `误差来源与机器精度及条件数分析` `11s` 完整闭合输出 `4076 completionTokens`）。
2. **XPath 连续追问根治 CSS `transform` 弹窗裁切**（`6d08582 -> cfd2ffb`）：溯源祖先包含块劫持 `position: fixed`，升级为挂载于 `document.body` 的原生 `<dialog>` 统一 `Modal`。
3. **RAG 智能问答「下周时间错位」排查**（`73f8961`）：动态注入 `Asia/Shanghai` 当前日期与星期，消除模型误判跨周。
4. **交付前终审 13 项安全漏洞与边界 Bug 根治**（`d0047a8` / `6b9233c`）：一次闭环实时会话状态核验、Session Fixation 轮换、CSRF 三 Cookie 检查、SSRF 拦截与禁随重定向、图片魔数校验、未登录屏蔽 `Ctrl+K`、401 自动登出、多日拖拽跨度与 Blob URL 回收。

---

## 四、项目中涉及的关键技术

### 4.1 架构分层与关键技术栈
- **前端工程化**：React 18.3 路由懒加载与 ECharts 独立分包、Zustand 轻量状态管理、`useSseStream` 统一解析四事件流与非 2xx SSE 错误体、原生 `<dialog>.showModal()` 锁定背景 `inert`、`popover="manual"` 顶层提醒重升、`xl`（`1280px`）提前响应式断点防窄屏挤压、全站 0 Emoji。
- **后端与异步通信**：Spring Boot `4.1.1` + OpenJDK `21` 按 `auth`、`admin`、`extract`、`calendar`、`qa`、`visualize`、`llm`、`common` 分包，坚持 Controller 轻薄化 -> Service 编排事务 -> `core` 纯算法核零框架依赖；`SseAsyncConfig` 启用虚拟线程执行器异步推流。
- **本地混合 RAG 检索与导出**：SQLite WAL 模式 + Flyway `V1~V3` 幂等迁移，事件原文切片与 `float32` BLOB 向量同库落盘，优先余弦相似度检索并在无向量模型时无缝降级 Okapi BM25；离线 Canvas 渲染长图海报与转义防注入的 RFC 5545 `.ics` 导出。

### 4.2 纵深安全防御矩阵

| 安全防线 | 关键实现 | 防护机制 |
| :--- | :--- | :--- |
| 实时会话核验与防暴力破解 | `ActiveUserStatusFilter` / `AuthService` | 每次请求回查 `enabled` 与角色/额度（停用即销毁 Session 返回 `401`）；登录与注册调用 `changeSessionId()`；连续失败 5 次锁定 10 分钟（HTTP `423`） |
| CSRF 与安全响应头 | `SecurityConfig` | 核验 `XSRF-TOKEN` / `ONETERM_SESSION` / `JSESSIONID` 三类 Cookie；输出 `nosniff`、`DENY`、`Referrer-Policy: strict-origin-when-cross-origin` |
| SSRF 防护与禁重定向 | `AdminService` / `RoutingLlmGateway` | 模型 `baseUrl` 仅允许 `http`/`https`，拦截元数据与链路本地 IP（保留 `localhost`/`127.0.0.1`）；上游客户端强制 `Redirect.NEVER` |
| 密钥加密与租户隔离 | `AesGcmCrypto` + Repository | 模型密钥 AES-256-GCM 密文存储并尾号脱敏；100% 参数化 SQL 绑定 `user_id`，跨用户越权一律返回 `404` |
| 内容、文件与提示词安全 | `ExtractService` / `HtmlSandboxValidator` | PNG/JPEG/WebP 文件头魔数校验；XML 数据边界隔离防注入；HTML 19 条正则 + 100KB 上限 + 无同源沙箱 iframe；未捕获异常统一脱敏 |

> **公网生产安全提醒**：为方便 10 分钟零配置评审体验，默认演示模式保留了预置体验账号与 `demo-load`；若部署至公网生产环境，须显式设置独立高强度 `ONETERM_SECRET_KEY`，替换默认管理员凭据并在反代层启用 HTTPS 与 Cookie `Secure` 标志。

### 4.3 仓库与交付目录结构

```text
OneTerm/
├── backend/                       # Spring Boot 4.1.1 + Java 21 后端工程（含 core 纯算法核）
├── frontend/                      # React 18.3 + TypeScript + Vite 前端工程
├── data/                          # 运行期 SQLite 数据库（不入库）
├── demo-launcher/                 # 启动器与全学期拟造示例数据集
├── docker/                        # Dockerfile 与支持 SSE 的 Nginx 配置
├── docs/                          # PRD、OpenAPI 契约、评测基准、验收报告、截图与 PDF
│   ├── prompts/                   # 00~08 主控、五子代理与完整对话历史快照
│   ├── api/openapi.yaml           # OpenAPI 3.0 接口契约
│   ├── API_CONTRACT.md            # 前后端 REST/SSE 接口契约速查
│   ├── OneTerm技术文档.md         # 精炼架构、安全与测试技术参考
│   ├── 作品介绍文档.md / .html    # 作品介绍离线同源源稿
│   ├── 比赛提交清单与自查表.md     # 交付产物与提交前自查表
│   ├── OneTerm-演示视频讲解脚本.md # 7 分钟拍摄与讲解脚本
│   ├── EVALUATION_BENCHMARK.md    # 离线 AI 自动化评测基准报告
│   ├── ACCEPTANCE_REPORT.md       # 全量验收核对报告
│   └── screenshots/               # 最新 12 张实机截图与 demo.gif
├── OneTerm/                       # 本地独立分发交付目录（不入库，含 OneTerm.zip）
├── .github/workflows/ci.yml       # GitHub Actions CI（JUnit 5 + Vitest + 构建）
├── .env.example                   # 环境变量配置模板
├── docker-compose.yml             # 容器编排配置
├── WORKLOG.md                     # 工程改动留痕日志
└── README.md                      # 本文档
```

---

## 五、项目相关的图片/照片

### 完整界面演示动图（12 帧）

![OneTerm 演示动图](docs/screenshots/demo.gif)

### 核心界面截图（12 张实机采集，`1440x900`）

| 登录与自助注册门户（`/login`） | 学期周视图日历（`/calendar`） | 冲突智能调解与顶层轻提醒 |
| :---: | :---: | :---: |
| ![login](docs/screenshots/login.png) | ![calendar](docs/screenshots/calendar.png) | ![conflict-resolve](docs/screenshots/conflict-resolve.png) |

| 顶栏智能提醒抽屉 | 快速测试提醒弹窗 | 学期负载热力图（ECharts） |
| :---: | :---: | :---: |
| ![reminders](docs/screenshots/reminders.png) | ![quick-test](docs/screenshots/quick-test.png) | ![workload](docs/screenshots/workload.png) |

| 考前复习计划与逾期顺延 | 多模态课表与 DeepSeek 识图 | RAG 智能问答与 4 步思考链 |
| :---: | :---: | :---: |
| ![review](docs/screenshots/review.png) | ![extract](docs/screenshots/extract.png) | ![qa](docs/screenshots/qa.png) |

| 可视化工坊与 4 步安全门禁 | 全局 Ctrl+K 快捷指令面板 | 管理后台与脱敏模型配置 |
| :---: | :---: | :---: |
| ![visualize](docs/screenshots/visualize.png) | ![command-palette](docs/screenshots/command-palette.png) | ![admin](docs/screenshots/admin.png) |

---

## 六、项目之前是否发表过或获奖说明

本项目「一学期 OneTerm」为参赛者全新自主研发的原创软件作品，**此前未在任何学术期刊、会议或公开技术平台发表过相关论文或文章，亦未曾参加过其他竞赛或获得过任何奖项**。本次为该作品的首次正式提交与评审展示。

---

## 七、项目原创性与演进说明

本项目 **并非在任何已有开源项目或他人代码基础上修改优化而来**，而是从零（`0 -> 1`）完成需求定义（[`docs/PRD.md`](docs/PRD.md)）、接口契约冻结（[`docs/api/openapi.yaml`](docs/api/openapi.yaml)）、数据库迁移建模（`V1__init.sql ~ V3__reminder_state.sql`）、前后端全栈实现、离线 AI 评测基准、终审安全加固与交付打包。开源仓库完整保留了 **68 次细粒度 Git 提交历史** 与 [`docs/prompts/`](docs/prompts/) 全套 Prompt 及真实对话链快照。

| 演进阶段 | 提交范围 | 代表性演进脉络 |
| :--- | :--- | :--- |
| **阶段 0：契约与骨架** | 第 1 ~ 10 次 | `556eea0` PRD 与主控 Prompt -> `611f08d` OpenAPI 3.0 -> `248dd1c` Flyway 骨架 -> `a2e1ea2` LlmGateway 与 Mock |
| **阶段 1：五子代理并行** | 第 11 ~ 29 次 | 抽取、日历纯算法核、RAG 检索、HTML 沙箱、AES-256-GCM 管理路由隔离并行落地并附单测 |
| **阶段 2：集成与体验打磨** | 第 30 ~ 53 次 | 全链路联调、SQLite 死锁修复、RAG 基准时间注入、Portal 弹窗根治、提醒体系与 `jlink` 发行包 |
| **国赛冲刺、加固与终版完善** | 第 54 ~ 68 次 | 虚拟线程 SSE、冲突智能调解、思考链与动作卡片、DeepSeek 视觉与 190 条全学期数据集、统一顶层交互组件、13 项安全/Bug 根治、自助注册与极简双模式门户、全学科可视化放行与防截断修复、全套文档及 GitHub 首页重构 |

---

## 参考文档索引

- 作品介绍文档（源稿）：[`docs/作品介绍文档.md`](docs/作品介绍文档.md) / [`docs/作品介绍文档.html`](docs/作品介绍文档.html) / [`docs/OneTerm-作品介绍文档.pdf`](docs/OneTerm-作品介绍文档.pdf)
- 技术参考与接口契约：[`docs/OneTerm技术文档.md`](docs/OneTerm技术文档.md) / [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md) / [`docs/api/openapi.yaml`](docs/api/openapi.yaml)
- 评测基准与验收报告：[`docs/EVALUATION_BENCHMARK.md`](docs/EVALUATION_BENCHMARK.md) / [`docs/ACCEPTANCE_REPORT.md`](docs/ACCEPTANCE_REPORT.md)
- 提交清单与视频脚本：[`docs/比赛提交清单与自查表.md`](docs/比赛提交清单与自查表.md) / [`docs/OneTerm-演示视频讲解脚本.md`](docs/OneTerm-演示视频讲解脚本.md)
