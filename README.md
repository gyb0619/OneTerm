# 一学期 OneTerm

> **口号：一学期，一张图**

「一学期 OneTerm」是一款面向在校大学生的智能教务日程整合与考前复习规划系统。系统将分散在周次 Excel 课表、通知截图、班级群公告与作业截止提醒中的零散信息整理成一张全学期全景图，基于确定性纯算法核检测时间冲突并计算学期加权负载热力图，同时集成 AI 冲突智能调解、带思考链与可执行动作卡片的 RAG 问答、DeepSeek 图像理解与防提示词注入对照、19 规则安全沙箱可视化工坊、离线高清学期海报导出、考前复习倒排与手机日历 `.ics` 导出。

---

## 一、10 分钟极速复现指南

### 1. 获取代码仓库
```bash
git clone https://github.com/gyb0619/OneTerm.git
cd OneTerm
```

### 2. 【极速推荐】独立发行包（零配置，免装 JDK / Node.js）
发行包位于 **`./OneTerm/2_复现性声明与10分钟极速重现/`** 目录下（含内置 `jlink` 精简 JRE）：
- **一键启动**：Windows 双击 **`start.bat`**（自动使用同目录 `jre/bin/java.exe`，就绪后打开 `http://localhost:8789/`）。
- **一键停止**：双击 **`stop.bat`** 安全停止后台服务。
- **交互启动器**：双击 **`launch.bat`**，支持示例数据重置、状态自检与账号查看。
- **命令行启动**：
  ```bash
  cd OneTerm/2_复现性声明与10分钟极速重现
  .\jre\bin\java.exe -Dfile.encoding=UTF-8 -jar oneterm.jar
  ```

> **预置体验账号**（登录页已默认预填）：
> - 用户名：`示例信息`
> - 密码：`Demo@123456`
> - 角色：`ADMIN`（工作区 `data/oneterm.db` 预置 **`2026-09-01 ~ 2027-01-15` 全学期 190 条日程**、**16 项复习考点（含 2 项逾期演示任务）**、**2 张通知截图样本** 与 **2 套预置交互式可视化页面**）。

### 3. 本地源码编译与运行
```bash
# 1. 安装前端依赖、执行前端单测并构建生产产物
cd frontend
npm ci
npm test
npm run build
cd ..

# 2. 同步前端静态产物至后端资源目录并运行后端测试（Windows PowerShell）
Copy-Item -Path frontend\dist\* -Destination backend\src\main\resources\static\ -Recurse -Force
mvn -B -f backend/pom.xml test

# 3. 从项目根目录启动服务（确保 SQLite 相对路径 ./data/oneterm.db 正确）
mvn -f backend/pom.xml spring-boot:run
```
启动完成后访问 `http://localhost:8789/`（离线 OpenAPI 调试台：`http://localhost:8789/swagger-ui/index.html`）。

### 4. 容器化一键部署（Docker Compose）
```bash
cp .env.example .env
docker compose up --build -d
```

---

## 二、核心技术栈与依赖清单

| 分层 | 组件 / 依赖 | 版本 | 用途 |
| :--- | :--- | :--- | :--- |
| 后端运行时 | OpenJDK | `21` | LTS 运行环境与虚拟线程（Virtual Threads）真异步 SSE |
| 后端框架 | Spring Boot | `4.1.1` | Web MVC、JDBC、Security、Validation、Flyway 集成 |
| 持久化与迁移 | SQLite (`sqlite-jdbc`) + Flyway | WAL 模式 / V1~V3 | 单文件零运维数据库、幂等建表迁移与 `float32` BLOB 向量 |
| 表格解析 | Apache POI (`poi-ooxml`) | `5.4.0` | `.xls` / `.xlsx` 周次课表与教务公告表格解析 |
| 前端核心 | React / React DOM / React Router | `18.3.1` / `6.28.0` | SPA 组件化架构与路由级懒加载代码分割 |
| 语言与构建 | TypeScript / Vite / Vitest | `~5.6.2` / `^6.0.5` / `^5.1.0` | 静态类型检查、生产分包与单元测试 |
| 样式与状态 | Tailwind CSS / Zustand | `^3.4.17` / `^5.0.2` | 学院风响应式布局与轻量全局状态管理 |
| 图表与渲染 | ECharts / `react-markdown` / `lucide-react` | `^5.6.0` / `^10.1.0` / `^0.468.0` | 负载热力图、周柱状图、问答富文本与线性图标 |

---

## 三、环境变量模板速查（`.env.example`）

复制项目根目录 [`.env.example`](.env.example) 为 `.env` 并按需填写（未配置任何外部 Key 时自动无缝降级为内置 Mock 演示网关）：

| 环境变量 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `SERVER_PORT` | `8789` | 服务监听端口 |
| `ONETERM_MOCK` | `false` | 设为 `true` 时强制走内置 Mock 网关 |
| `DEEPSEEK_API` / `DEEPSEEK_API_KEY` | 空 | 设置后自动直连 DeepSeek 对话与图像理解 |
| `DEEPSEEK_BASE_URL` / `DEEPSEEK_MODEL` | `https://api.deepseek.com` / `deepseek-chat` | DeepSeek 对话端点与模型标识 |
| `DEEPSEEK_VISION_BASE_URL` / `DEEPSEEK_VISION_MODEL` | `https://api.deepseek.com` / `deepseek-flash` | DeepSeek 图像理解端点与模型标识 |
| `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `OPENAI_MODEL` | 空 / OpenAI 官方 / `gpt-4o-mini` | 兼容 OpenAI 协议的其他厂商接口 |
| `VISION_API_KEY` / `EMBEDDING_API_KEY` | 空 | 可选的独立识图与向量模型密钥 |
| `ONETERM_SECRET_KEY` | 开发默认值 | AES-256-GCM 加密入库 API Key 的主密钥（生产环境务必替换） |
| `ONETERM_ADMIN_USERNAME` / `ONETERM_ADMIN_PASSWORD` | `示例信息` / `Demo@123456` | 首次启动自动创建的管理员凭据 |
| `ONETERM_DB_PATH` | `./data/oneterm.db` | SQLite 数据库文件路径 |

> **大模型双支持调度优先级**：用户显式偏好模型 > 管理后台数据库启用模型（AES-256-GCM 加密存储） > 系统环境变量模型 > 内置 Mock 网关降级。

---

## 四、自动化测试与离线 AI 评测基准

- **后端全量测试**（含安全回归与离线 AI 评测基准）：
  ```bash
  mvn -B -f backend/pom.xml test
  ```
  最新实测：**`Tests run: 88, Failures: 0, Errors: 0, Skipped: 1`（`BUILD SUCCESS`）**。
  - `AuthAndSecurityTest`：**13/13 通过**（覆盖 401/403、连续 5 次锁号 423、停用账号旧 Session 立即失效、登录/注册会话 ID 轮换、自助注册 `201` 与最小权限 `USER`、重复/保留名/弱密码校验、CSRF Cookie 防绕过、SSRF 非法协议/元数据 IP 拦截、图片魔数校验）。
  - `TimetableWeekParserTest`：使用 JUnit 5 `assumeTrue` 防脆断言，缺少本地私有模板时自动安全跳过（`Skipped: 1`）。
- **前端单元测试**：
  ```bash
  npm --prefix frontend test
  ```
  最新实测：**`5 passed (5)`**（`dateUtils.test.ts`）。
- **离线 AI 自动化评测基准**（详见 [`docs/EVALUATION_BENCHMARK.md`](docs/EVALUATION_BENCHMARK.md) 与 [`docs/ACCEPTANCE_REPORT.md`](docs/ACCEPTANCE_REPORT.md)）：
  - HTML 沙箱恶意载荷拦截：**19/19 (100.0%)**；提示词注入主题拦截：**4/4 (100.0%)**；合法预置放行：**2/2 (100.0%)**；
  - RAG 检索消融（10 条问句）：BM25 Recall@1/3/4 **100%**（`0.937 ms/query`），64 维向量 Recall@3/4 **100%**（`0.154 ms/query`）；
  - 全学期合成压测（200 条事件 / 16 项考点 / 137 天热力图）：总耗时 **`30.73 ms`**，冲突避让 **`16/16`**、考前排期 **`16/16`**；
  - JSON 抽取容错与拒收：合法变体容错 **3/3 (100.0%)**，非法载荷拦截 **4/4 (100.0%)**。

---

## 五、核心功能全景

1. **多模态课表导入、DeepSeek 图像理解与防提示词注入演示 (`/extract`)**：
   - 登录页支持「账号登录 / 注册新账号」切换（`POST /api/auth/register`，默认赋予 `USER` 权限与 `100,000` 每日额度，校验用户名格式与密码强度）；
   - 支持周次 `.xls/.xlsx` 课表展开、文本粘贴、`.txt` 与 PNG/JPEG/WebP 图片上传（校验文件头魔数）；
   - 集成 DeepSeek 图像理解（`deepseek-flash`）、原图与识别文本并排对照灯箱、防提示词注入测试样本及 Java 21 虚拟线程真异步 SSE 流式抽取。
2. **学期日历、冲突智能调解与负载热力图 (`/calendar`)**：
   - 纯函数 `[start, end)` 左闭右开区间检测重叠冲突，内置 `ConflictFreeSlotFinder` 生成无重叠改期槽位与请假协调说明，支持一键应用并同步更新 RAG 切片；
   - 支持周课表卡片拖拽改期（保留跨午夜/多日天数跨度）、加权学期热力图（考试 5 / 作业截止 3 / 课程 2 / 活动通知 1）、逾期复习任务一键顺延重排；
   - 一键离线 Canvas 导出「一学期，一张图」高清 PNG 海报与内嵌多级本地闹钟的 `.ics` 手机日历。
3. **带思考链与动作卡片的 RAG 教务问答 (`/qa`)**：
   - 向量余弦检索（无向量模型无缝降级 BM25），动态注入 `Asia/Shanghai` 基准时间防止跨周误判；
   - 实时流式展示 4 步检索与推理时间轴、实时动态快捷提问、底部原文引用卡片一键定位日历，以及确认后写入日历的可执行动作卡片。
4. **19 规则安全沙箱知识点可视化工坊 (`/visualize`)**：
   - 流式生成单文件交互式算法/网络协议演示 HTML；后端校验体积 <= 100KB 与 19 类违禁规则（含外链、`fetch`/WS、`meta refresh`、`base`、`window.open`、`top/parent.location`、`form action`），前端 `sandbox="allow-scripts"`（无 `allow-same-origin`）隔离渲染并展示 4 步安全门禁条。
5. **全站一致交互与纵深安全体系**：
   - 全局 `Ctrl+K` 快捷命令与全学期搜索面板、智能自定义右键快捷菜单、Top-Layer 全局右上角轻提醒（`popover="manual"`）、统一 `CustomSelect` 与原生 `<dialog>` 模态框；
   - 全链路 Token 消耗知情同意弹窗（支持免确认模式并于右上角提示实际消耗），1280px 提前响应式导航切换；
   - 实时停用/降权会话拦截、登录会话 ID 轮换、CSRF 双重 Cookie 核验、AES-256-GCM 密钥加密、SSRF 协议/元数据 IP 拦截与禁随重定向、`Referrer-Policy` 响应头。

---

## 六、系统演示动图与最新界面截图

### 完整界面演示动图

![OneTerm 演示动图](docs/screenshots/demo.gif)

### 核心界面截图（12 张实机采集）

| 登录门户 | 学期日历与近期日程提醒 | 冲突智能调解方案 |
| :---: | :---: | :---: |
| ![login](docs/screenshots/login.png) | ![calendar](docs/screenshots/calendar.png) | ![conflict-resolve](docs/screenshots/conflict-resolve.png) |

| 顶栏日程提醒面板 | 快速测试提醒弹窗 | 学期负载统计 |
| :---: | :---: | :---: |
| ![reminders](docs/screenshots/reminders.png) | ![quick-test](docs/screenshots/quick-test.png) | ![workload](docs/screenshots/workload.png) |

| 考前复习计划与逾期顺延 | 课表与 DeepSeek 识图导入 | 智能问答与推理思考链 |
| :---: | :---: | :---: |
| ![review](docs/screenshots/review.png) | ![extract](docs/screenshots/extract.png) | ![qa](docs/screenshots/qa.png) |

| 可视化工坊与 4 步门禁 | 全局 Ctrl+K 快捷指令面板 | 管理后台 |
| :---: | :---: | :---: |
| ![visualize](docs/screenshots/visualize.png) | ![command-palette](docs/screenshots/command-palette.png) | ![admin](docs/screenshots/admin.png) |

---

## 七、仓库与交付目录结构

```text
OneTerm/
├── backend/                     # Spring Boot 4.1.1 + Java 21 后端工程（含 core 纯算法核）
├── frontend/                    # React 18.3 + TypeScript + Vite 前端工程
├── data/                        # 运行期 SQLite 数据库（不入库）
├── demo-launcher/               # 启动器与全学期拟造示例数据集
├── docker/                      # Dockerfile 与支持 SSE 的 Nginx 配置
├── docs/                        # PRD、OpenAPI 契约、评测基准、验收报告、截图与 PDF 文档
│   ├── prompts/                 # 00~08 主控、五子代理与完整对话历史快照
│   ├── api/openapi.yaml         # OpenAPI 3.0 接口契约
│   ├── API_CONTRACT.md          # 前后端 REST/SSE 接口契约速查
│   ├── OneTerm技术文档.md        # 精炼架构、安全与测试技术参考
│   ├── 作品介绍文档.md / .html  # 作品介绍离线同源源稿
│   ├── 比赛提交清单与自查表.md   # 交付产物与提交前自查表
│   ├── OneTerm-演示视频讲解脚本.md # 7 分钟拍摄与讲解脚本
│   ├── EVALUATION_BENCHMARK.md  # 离线 AI 自动化评测基准报告
│   ├── ACCEPTANCE_REPORT.md     # 全量验收核对报告
│   ├── NATIONAL_TODO.md         # 冲刺收尾清单
│   └── screenshots/             # 最新 12 张实机截图与 demo.gif
├── OneTerm/                     # 独立分发交付目录（不入库）
│   ├── 1_代码仓库与演进记录/     # 1.1 Git 日志、1.2 Prompt 快照与截图、1.3 完整源码
│   ├── 2_复现性声明与10分钟极速重现/  # 精简 JRE、Jar 包、一键启停脚本与模板
│   └── 3_演示视频与技术文档/     # 3.1 2K 演示视频、3.2 作品介绍文档 PDF
├── .github/workflows/ci.yml     # GitHub Actions CI（JUnit 5 + Vitest + 构建）
├── .env.example                 # 环境变量配置模板
├── docker-compose.yml           # 容器编排配置
├── WORKLOG.md                   # 工程改动留痕日志
└── README.md                    # 本文档
```
