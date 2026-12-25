# 一学期 OneTerm 前后端架构与接口契约规范

> 本契约依据现行 `backend/src/main/java/com/oneterm/` 全部 7 个业务控制器及 `WebSpaAndDocsConfig` 整理校准（机器可读规范见 `docs/api/openapi.yaml`，离线调试台：`http://localhost:8789/swagger-ui/index.html`）。

---

## 1. 工程与端口约定

- **默认监听端口**：`8789`（前后端一体或 Docker Compose Nginx 反代均暴露 `8789`；容器 HTTPS 可选 `8443`）。
- **数据库**：SQLite 嵌入式数据库（`WAL` 模式，默认 `./data/oneterm.db`），通过 Flyway `V1__init.sql ~ V3__reminder_state.sql` 幂等迁移。
- **时区规范**：全部日期、冲突区间与今日 Token 额度重置基准均显式采用 `Asia/Shanghai`（`+08:00`）。

---

## 2. 鉴权机制与角色矩阵

| 请求头 / Cookie | 适用范围 | 说明 |
| :--- | :--- | :--- |
| `ONETERM_SESSION`（HttpOnly, SameSite=Lax） | 全部受保护接口 | Spring Security 会话凭据；每次请求由 `ActiveUserStatusFilter` 实时核验启用状态与角色/额度 |
| `XSRF-TOKEN` Cookie + `X-XSRF-TOKEN` 头 | 全部非幂等写请求 | 携带 `XSRF-TOKEN` / `ONETERM_SESSION` / `JSESSIONID` 任一 Cookie 时强制校验 CSRF 请求头 |

角色权限：`USER`（普通用户，行级 `user_id` 隔离，默认 `100,000 Tokens/天`）、`ADMIN`（管理员，额外拥有 `/api/admin/**` 用户、模型与全站审计日志管理权限）。

---

## 3. RESTful 与 SSE 全量接口契约

### 3.1 认证与偏好（`AuthController` · `/api/auth`）

| 方法 | 路径 | 权限 | 说明 |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/login` | 公开 | 账号密码登录；成功后轮换会话 ID 防会话固定，连续失败 5 次返回 `423 ACCOUNT_LOCKED` 锁定 10 分钟 |
| `POST` | `/api/auth/register` | 公开 | 自助注册普通用户（校验 2-32 位用户名、禁止 `admin` 保留名、8-64 位字母+数字密码与大小写不敏感唯一性），强制赋予 `USER` 权限与 `100,000` 每日额度并轮换会话 ID 登录（`201 Created`） |
| `POST` | `/api/auth/demo-load` | 公开 | 幂等初始化预置示例数据并登录体验账号 |
| `POST` | `/api/auth/logout` | 已鉴权 | 销毁服务端会话并清空安全上下文 |
| `GET` | `/api/auth/me` | 已鉴权 | 获取当前用户信息、角色、今日已用 Token 与 `mockMode` 状态 |
| `GET` | `/api/auth/models` | 已鉴权 | 获取当前已启用的对话模型列表（含数据库启用项与系统环境变量虚拟模型） |
| `PUT` | `/api/auth/preferred-model` | 已鉴权 | 设置当前用户偏好的对话模型 ID |

### 3.2 多模态导入与事件管理（`ExtractController` / `EventController`）

| 方法 | 路径 | 权限 | 说明 |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/extract/file` | 已鉴权 | 上传 `.txt` / `.xls` / `.xlsx` / 图片（`.png/.jpg/.jpeg/.webp`，强制魔数校验），返回提取文本与 `usage` |
| `POST` | `/api/extract/timetable` | 已鉴权 | 上传周次课表（`.xls/.xlsx`），结合开学日期与起止周次展开日程 |
| `POST` | `/api/extract/stream` | 已鉴权 | Java 21 虚拟线程异步 SSE 流式抽取结构化事件，JSON 校验失败自动重试一次 |
| `POST` | `/api/events/batch` | 已鉴权 | 批量确认入库事件，并同步生成 `chunks` 原文切片与向量 |
| `GET` | `/api/events` | 已鉴权 | 查询当前用户事件列表（支持 `type`、`start`、`end` 过滤） |
| `POST` | `/api/events` | 已鉴权 | 手动新增单条事件并同步切片 |
| `PUT` | `/api/events/{id}` | 已鉴权 | 编辑指定事件（强制 `user_id` 校验，越权或不存在返回 `404`） |
| `DELETE` | `/api/events/{id}` | 已鉴权 | 删除指定事件及关联切片（越权返回 `404`） |

### 3.3 日历、冲突智能调解、提醒与导出（`CalendarController` · `/api/calendar`）

| 方法 | 路径 | 权限 | 说明 |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/calendar/overview` | 已鉴权 | 返回全学期事件、复习知识点、冲突对、每日热力图、每周密度及最忙/最空统计 |
| `GET` | `/api/calendar/reminders` | 已鉴权 | 聚合今日日程、临期考试、截止提醒、冲突与复习待办（支持 `referenceDate` 与 `smartFallback`） |
| `POST` | `/api/calendar/reminders/{itemId}/dismiss` | 已鉴权 | 忽略指定提醒项（持久化于 `reminder_state`） |
| `POST` | `/api/calendar/reminders/{itemId}/snooze` | 已鉴权 | 稍后提醒指定分钟数（默认 `60` 分钟） |
| `POST` | `/api/calendar/reminders/restore` | 已鉴权 | 一键恢复全部已忽略或延后提醒 |
| `GET` | `/api/calendar/conflicts` | 已鉴权 | 获取当前用户全部重叠冲突对（左闭右开区间） |
| `POST` | `/api/calendar/conflicts/resolve` | 已鉴权 | 基于优先级与 `ConflictFreeSlotFinder` 生成零重叠改期方案与请假协调说明 |
| `POST` | `/api/calendar/conflicts/apply` | 已鉴权 | 一键应用改期方案并同步更新 RAG 向量切片 |
| `GET` / `POST` | `/api/calendar/review-topics` | 已鉴权 | 查询/新增复习知识点（支持 `eventId` 过滤） |
| `POST` | `/api/calendar/courses/suggest-topics` | 已鉴权 | 智能提炼指定课程核心考前知识点大纲（返回 `usage`） |
| `POST` | `/api/calendar/review-topics/batch` | 已鉴权 | 批量导入考点并可选自动排期 |
| `POST` | `/api/calendar/review-topics/schedule` | 已鉴权 | 执行避冲考前倒排排期（支持 `startDate` 指定顺延起始日） |
| `PUT` / `DELETE` | `/api/calendar/review-topics/{id}` | 已鉴权 | 修改/勾选/删除指定复习知识点（越权返回 `404`） |
| `GET` | `/api/calendar/export.ics` | 已鉴权 | 导出标准 RFC 5545 `.ics` 文件（转义防注入，支持自定义 `examLeadMinutes`、`deadlineLeadMinutes`、`classLeadMinutes`） |

### 3.4 教务 RAG 问答（`QaController` · `/api/qa`）

| 方法 | 路径 | 权限 | 说明 |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/qa/index` | 已鉴权 | 重建当前用户事件原文切片与向量索引（返回 `usage`） |
| `POST` | `/api/qa/ask/stream` | 已鉴权 | 虚拟线程异步 SSE 流式 RAG 问答（动态注入 `Asia/Shanghai` 基准时间、4 步推理进度、原文引用与可执行动作卡片） |
| `GET` | `/api/qa/history` | 已鉴权 | 获取当前用户问答历史（`limit` 默认 `50`） |
| `DELETE` | `/api/qa/history/{id}` | 已鉴权 | 删除单条问答历史 |
| `DELETE` | `/api/qa/history` | 已鉴权 | 清空当前用户全部问答历史 |

### 3.5 知识点可视化工坊（`VisualizeController` · `/api/visualize`）

| 方法 | 路径 | 权限 | 说明 |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/visualize/generate/stream` | 已鉴权 | 虚拟线程异步 SSE 流式生成单文件交互式 HTML；经 19 条规则与 100KB 门禁校验，首次失败自动带错因重试一次 |
| `GET` | `/api/visualize` | 已鉴权 | 获取当前用户可视化列表（支持 `topicId` 过滤） |
| `GET` | `/api/visualize/{id}` | 已鉴权 | 获取单条可视化详情（越权返回 `404`） |
| `DELETE` | `/api/visualize/{id}` | 已鉴权 | 删除指定可视化记录（越权返回 `404`） |

### 3.6 管理后台（`AdminController` · `/api/admin`，限 `ADMIN`）

| 方法 | 路径 | 说明 |
| :--- | :--- | :--- |
| `GET` / `POST` | `/api/admin/users` | 查看全部用户与今日 Token 用量 / 新增账号 |
| `PUT` | `/api/admin/users/{id}` | 启停账号、调整角色或每日 Token 额度（停用即时销毁旧 Session） |
| `POST` | `/api/admin/users/{id}/reset-password` | 重置密码并解除登录锁定 |
| `GET` / `POST` | `/api/admin/llm-configs` | 查看脱敏尾号模型列表（含系统环境变量虚拟模型）/ 新增加密模型（`baseUrl` 校验 HTTP/HTTPS 与 SSRF 黑名单） |
| `PUT` / `DELETE` | `/api/admin/llm-configs/{id}` | 修改或删除模型配置 |
| `GET` | `/api/admin/usage-logs` | 查询最近 200 条 Token 消耗审计日志（支持 `userId` 过滤） |

---

## 4. 统一 SSE 四事件协议与 `ErrorCode` 语义

全部流式接口（`/api/extract/stream`、`/api/qa/ask/stream`、`/api/visualize/generate/stream`）统一输出以下四类 SSE 事件：`progress`（阶段进度）、`delta`（文本增量）、`done`（结构化结果与 `usage`）、`error`（错误码与提示文案）。

| `ErrorCode` | HTTP 状态 | 默认语义说明 |
| :--- | :---: | :--- |
| `BAD_REQUEST` | `400` | 请求参数不合法、危险 `baseUrl` 或图片魔数不匹配 |
| `UNAUTHORIZED` | `401` | 未登录、会话过期或账号已被停用 |
| `FORBIDDEN` | `403` | 无权限执行该操作或缺少有效 CSRF 请求头 |
| `NOT_FOUND` | `404` | 请求的资源不存在或跨租户越权访问 |
| `CONFLICT` | `409` | 数据已存在或发生冲突 |
| `VALIDATION_FAILED` | `422` | 生成内容经自动重试后仍未通过结构/沙箱校验 |
| `ACCOUNT_LOCKED` | `423` | 连续登录失败 5 次，账号锁定 10 分钟 |
| `QUOTA_EXCEEDED` | `429` | 今日大模型 Token 额度已用尽 |
| `INTERNAL_ERROR` | `500` | 服务器内部错误（不回传堆栈详情） |
| `LLM_UPSTREAM_ERROR` | `502` | 上游大模型服务调用异常（已脱敏密钥） |
