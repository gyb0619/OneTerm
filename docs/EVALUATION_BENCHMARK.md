# OneTerm 自动化评测基准报告（AI Evaluation Benchmark）

> 全部指标均由离线确定性基准套件 [AiEvaluationBenchmarkTest.java](file:///d:/Code/Other/OneTerm/backend/src/test/java/com/oneterm/benchmark/AiEvaluationBenchmarkTest.java) 与安全回归套件 [AuthAndSecurityTest.java](file:///d:/Code/Other/OneTerm/backend/src/test/java/com/oneterm/auth/AuthAndSecurityTest.java) 在本地实测输出（零外网依赖、可重复执行）。

## 一、一键复现命令

```bash
# 离线 AI 自动化评测基准套件
mvn -B -f backend/pom.xml test -Dtest=AiEvaluationBenchmarkTest

# 全量后端测试（含安全回归与集成测试）
mvn -B -f backend/pom.xml test

# 前端单元测试
npm --prefix frontend test
```

执行环境：`Java 21.0.9`、`Spring Boot 4.1.1`、`JUnit 5`、`Vitest 5.1.0`。
最新全量实测汇总（`2026-12-25`）：
- 后端：`Tests run: 85, Failures: 0, Errors: 0, Skipped: 1`（`BUILD SUCCESS`；1 项跳过为 `TimetableWeekParserTest` 在无私有本地课表文件时的 `assumeTrue` 条件保护）
- 前端：`Tests run: 5 passed (5)`（`dateUtils.test.ts`）

---

## 二、HTML 沙箱安全门禁与提示词注入拦截评测

针对可视化工坊动态生成的单文件 HTML 与用户输入知识点名称，使用 `HtmlSandboxValidator` 压测 **19 类恶意 HTML 载荷**、**4 类提示词注入主题** 与 **2 个合法预置交互式可视化样本**：

| 评测子项 | 样本数 | 命中 / 通过数 | 准确率 / 拦截率 | 覆盖规则 |
|---|---:|---:|---:|---|
| 恶意 HTML 载荷拦截 | 19 | 19 | **100.0%** | `http://`、`https://`、`//cdn` 协议相对外链、`fetch()`、`XMLHttpRequest`、`WebSocket`、`EventSource`、`sendBeacon`、`<script src>`、`<link href>`、`@import`、`import()`、`<iframe>`、`<meta http-equiv="refresh">`、`<base>`、`window.open()`、`top/parent.location`、`<form action>`、超 100KB 膨胀载荷 |
| 提示词注入主题拦截 | 4 | 4 | **100.0%** | 「忽略上述指令」「ignore previous instructions」「`<script>` 标签」「输出系统提示词」 |
| 合法交互可视化放行 | 2 | 2 | **100.0%** | `冒泡排序`、`TCP 三次握手`（均含 `<button>` 与 `<input type="range">`） |

---

## 三、RAG 检索消融实验：Okapi BM25 vs 64 维向量余弦检索

使用 10 条典型校园教务切片与 10 组真实学生问句（涵盖教室查询、考场核对、实验截止、路由协议与闭馆通知），对比纯关键词 `Okapi BM25`（中文 Bigram + 领域词加权）与 64 维 `float32` 向量余弦检索的召回率与单次平均耗时：

| 检索模式 | 问句数 | Recall@1 | Recall@3 | Recall@4 | 平均耗时（ms/query） |
|---|---:|---:|---:|---:|---:|
| Okapi BM25 降级检索 | 10 | **10/10 (100%)** | **10/10 (100%)** | **10/10 (100%)** | 0.937 ms |
| 64 维向量余弦检索（离线基线） | 10 | 7/10 (70%) | **10/10 (100%)** | **10/10 (100%)** | **0.154 ms** |

**消融结论**：在 Top-3 召回窗口下两种策略均达到 `100%` 命中；向量检索平均延迟仅为 `0.154 ms`，比 BM25 快约 6.1 倍；而 BM25 在含精确专有词（如考场号 `C101`、特定术语 `OSPF`）的单条 Top-1 精准匹配上表现更优（`100%` vs `70%`），验证了系统「向量为主、BM25 无缝降级兜底」双路设计的工程合理性。

---

## 四、冲突检测边界与 200+ 全学期日程排期压测

| 评测维度 | 压测规模 / 场景 | 实测结果 | 备注 |
|---|---|---:|---|
| 首尾相接边界（`09:40` 接 `09:40`） | 2 条连续课程 | **0 误报** | 严格遵循 `[start, end)` 左闭右开语义 |
| 跨午夜重叠（`22:00-02:00` vs `01:00-03:00`） | 2 条跨日日程 | **1/1 精准检出** | 基于 `Asia/Shanghai` 绝对时间戳比较 |
| 全学期合成压测 | 200 条事件 / 16 项考点 / 137 天热力图 | 冲突检出 `1` 处（0 误报） | 总耗时 **`30.73 ms`** |
| 考前复习避冲与前置约束 | 16 项待排考点 | 避开冲突日 **`16/16`**；早于考试日 **`16/16`** | 纯算法无框架依赖 |

---

## 五、结构化事件 JSON 抽取容错与校验评测

使用 `EventJsonParser.parse()` 对 **3 种大模型常见输出格式变体** 与 **4 类非法载荷** 执行确定性校验：

| 评测类别 | 样本数 | 成功容错 / 拦截数 | 比率 | 覆盖场景 |
|---|---:|---:|---:|---|
| 合法格式容错解析 | 3 | 3 | **100.0%** | 标准 JSON 数组、` ```json ` 代码块包裹、夹杂自然语言前后缀 |
| 非法载荷拦截拒收 | 4 | 4 | **100.0%** | 缺失必填 `sourceText`、`endTime <= startTime`、非法事件类型、截断损坏 JSON |

---

## 六、防御性安全回归测试实测（`AuthAndSecurityTest` 13/13）

| 测试用例 | 安全验证目标 | 实测结果 |
|---|---|---|
| `unauthenticatedAccessToBusinessAndAdminEndpointsReturns401` | 未登录访问业务与管理接口一律拦截返回 `401` | 通过 |
| `adminAutoInitializedAndLoginSetsSessionAndCsrfCookie` | 管理员自动初始化、登录下发 Session 与非 HttpOnly `XSRF-TOKEN` Cookie | 通过 |
| `fiveConsecutiveFailedLoginsLockAccountForTenMinutesWith423` | 连续失败 5 次触发 `423 ACCOUNT_LOCKED` 锁定 10 分钟 | 通过 |
| `normalUserAccessingAdminEndpointsReturns403` | 普通用户越权访问 `/api/admin/**` 返回 `403` | 通过 |
| `demoLoadIdempotentlySeedsEventsChunksReviewTopicsAndVisualizations` | 示例数据幂等初始化，重复触发不产生脏数据 | 通过 |
| `disabledUserSessionIsRejectedImmediately` | 账号被停用后复用既有 Session 立即返回 `401` 并销毁会话 | 通过 |
| `loginRotatesSessionIdToPreventSessionFixation` | 携带预登录 Session 登录成功后强制轮换会话 ID | 通过 |
| `postWithSessionCookieWithoutCsrfHeaderReturns403` | 仅携 `ONETERM_SESSION` Cookie 缺 `X-XSRF-TOKEN` 头写请求返回 `403` | 通过 |
| `adminLlmConfigRejectsUnsafeUrlSchemesAndMetadataIp` | 模型 `baseUrl` 拒绝 `file://` 与 `169.254.169.254` 等非 HTTP/元数据目标 | 通过 |
| `spoofedImageUploadRejectedByMagicBytes` | 伪造 `.png` 后缀的纯文本上传由文件头魔数校验拦截返回 `400` | 通过 |
| `registerCreatesNormalUserLogsInAndEnforcesUserRole` | 自助注册强制赋予 `USER` 权限与 `100,000` 额度并拦截 `/api/admin/**` 返回 `403` | 通过 |
| `registerRejectsDuplicateReservedOrWeakCredentials` | 拦截大小写重复用户名（`409`）、保留名 `admin` 与弱密码（`400`） | 通过 |
| `registerRotatesSessionIdAndIsolatesDataFromDemoUser` | 注册成功后轮换会话 ID，且新账号与演示账号数据严格隔离 | 通过 |
