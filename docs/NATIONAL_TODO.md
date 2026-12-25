# 一学期 OneTerm — 国赛冲刺待完成清单（NATIONAL_TODO）

> 本文档归档国赛提交截止前（2026 年 12 月 27 日）已完成与仍待推进的各项收尾工作（最新同步日期：`2026-12-25`）。
> 核心功能改造、全学期 190 条数据集、5 大加分亮点、全站交互规范化与最终 13 项安全/Bug 根治均已在源码中落地并通过验证。

---

## 一、演示视频升级（按用户要求本次未重录）

- [ ] **实机录制 2 分 30 秒以上真实 AI 协同开发过程**
  - **目标**：替换当前 [3.1_OneTerm-演示视频-2K.mp4](file:///d:/Code/Other/OneTerm/OneTerm/3_演示视频与技术文档/3.1_OneTerm-演示视频-2K.mp4) 后半段静态双栏切换画面。
  - **建议素材**：实机录屏展示「输入 Prompt 落地核心功能或引导 AI 根治真实报错 -> 查看 `git diff` -> 终端实跑 `mvn test` 全绿」。
  - **验收标准**：时长 >= 2 分钟，不出现无关个人窗口与编码工具名称。
- [ ] **在 `/extract` 页补录真实 DeepSeek 图像理解 OCR 与防注入演示镜头**
- [ ] **补录进阶亮点实机画面**（智能调解一键改期、RAG 思考链与动作卡片、4 步安全门禁条、海报导出、`Ctrl+K`/右键菜单）
- [ ] **评估配音与解说字幕**

---

## 二、Git 仓库同步与细粒度演进记录

- [x] **推前脱敏与 `.gitignore` 自检**（补充 `*.mp4` 忽略规则，核对无 `.env`、真实 API Key、私钥、`*.db*`、`*.jar`、`*.zip` 误入）。
- [x] **按模块精准分批提交并推送至 `origin/main`**（拆分为 8 次细粒度提交，累计 61 次提交）。
- [ ] **无痕窗口核验远端 GitHub 公开仓库可访问性**（`https://github.com/gyb0619/OneTerm`）。

---

## 三、文档、截图与 CI 质量补强（已于 2026-12-25 完成）

- [x] **重构并扩充 `OneTerm-作品介绍文档.pdf`（<= 30 页）**
  - 补强意图控制策略、架构设计与安全纵深、离线评测基准、可复现性论证，并替换最新 10 张实机高清截图，同步至 `docs/` 与 `OneTerm/3_演示视频与技术文档/`。
- [x] **更新 [EVALUATION_BENCHMARK.md](file:///d:/Code/Other/OneTerm/docs/EVALUATION_BENCHMARK.md)**
  - 同步 19/19 恶意 HTML 载荷拦截、RAG 消融最新实测耗时、200 事件 `30.73 ms` 压测以及 `AuthAndSecurityTest` 10/10 安全回归表。
- [x] **更新 [ACCEPTANCE_REPORT.md](file:///d:/Code/Other/OneTerm/docs/ACCEPTANCE_REPORT.md)**
  - 更新为最新后端 85 项 JUnit 5 + 前端 5 项 Vitest，补齐国赛进阶能力与安全加固验收表。
- [x] **升级 [.github/workflows/ci.yml](file:///d:/Code/Other/OneTerm/.github/workflows/ci.yml)**
  - 在 `frontend-build` 任务中新增 `npm test`（Vitest）步骤。
- [x] **完善根目录 [README.md](file:///d:/Code/Other/OneTerm/README.md) 与 [.env.example](file:///d:/Code/Other/OneTerm/.env.example)**
  - 补齐 `git clone` 命令、完整前后端依赖版本清单、环境变量速查表、190 条全学期数据集与 10 张最新截图展示。
- [x] **补充 [08-conversation-history-snapshot.md](file:///d:/Code/Other/OneTerm/docs/prompts/08-conversation-history-snapshot.md) 对话链 6~7**
- [x] **重新采集 10 张最新实机界面截图并重建 `docs/screenshots/demo.gif`**

---

## 四、最终交付包重打与洁净复现演练

- [ ] **清理 `OneTerm/OneTerm.zip` 防套娃**（执行前先确认路径）。
- [ ] **重新打包并同步 `OneTerm/` 可执行交付物**
  - 执行 `mvn -f backend/pom.xml package -DskipTests` 更新 `OneTerm/2_复现性声明与10分钟极速重现/oneterm.jar`；
  - 将最新业务源码同步至 `OneTerm/1_代码仓库与演进记录/1.3_完整项目源代码/`；
  - 若有新 Git 提交，同步刷新 `1.1_代码仓库地址与Git提交日志.md`。
- [ ] **洁净环境 10 分钟复现自测**
  - 双击 `OneTerm/2_复现性声明与10分钟极速重现/start.bat` 验证无报错启动与全链路交互，结束后运行 `stop.bat` 安全停止。
