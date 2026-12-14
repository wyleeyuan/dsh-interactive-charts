# dsh-interactive-charts 进度总览

> 协作约定：不使用真实姓名，统一以 Git 邮箱标识成员。
> 远程仓库：`https://github.com/wyleeyuan/dsh-interactive-charts`（SSH：`git@github.com:wyleeyuan/dsh-interactive-charts.git`）
> 详细实现过程与交接说明见 [开发记录（DEV_LOG.md）](./DEV_LOG.md)。

## 一、成员与目录分工

| 成员（Git 邮箱） | 角色与主攻方向 | 主要负责目录 / 文件 |
| --- | --- | --- |
| `wyleeyuan@gmail.com` | 成员 A：前端渲染与交互体验 | `src/client/`、`cordis.patch.yml`、前端构建与组件测试 |
| `whiplash2026@gmail.com` | 成员 B：Spec 编译层与宿主引导 | `src/schema/`、`src/host/`、单测与提示词/文档验收 |

## 二、当前进度快照

| 成员（Git 邮箱） | 当前已完成 | 正在进行 | 下一步计划 | 阻塞项 |
| --- | --- | --- | --- | --- |
| `wyleeyuan@gmail.com` | Step 1、Step 3、Step 5、Step 7、Step 7.5、**Step 9 已完成**——补充预编译 `dist/` 与 `prepare` 脚本实现 GitHub 仓库链接零构建安装，在 DeepSeek Harness Desktop `0.2.2-rc.5` 实机跑通双系列柱状图、HTTP 缓存交互流程图、市场份额饼图与 Markdown 表格一键转折线图并导出 4 份真实矢量 SVG 归档至 `docs/assets/`，补齐 `README.md` 安装复现与演示图 | 无 | 路线图 10 步已全部完成。可协助处理 Step 10 列出的 4 个已知问题（见 DEV_LOG `[Step 10]`） | 无 |
| `whiplash2026@gmail.com` | Step 2 `bbbfdfe`、Step 4 `626d5f4`、Step 6 `07e5687`、Step 8 已完成（实机回归 19 条全部通过）；**Step 10 已完成**——发布检查逐项实测、修复一个系列上限的缺陷、新增 `docs/ARCHITECTURE.md` 与 `docs/AI_REVIEW.md`，79/79 测试通过 | 无 | 路线图 10 步已全部完成。`flow` 轨道在 Step 9 改过提示词后未重跑实机回归，建议下次改动前先跑演示集的 F1–F3、E2、E3 | 无 |

## 三、5 阶段 10 步开发路线图

### 阶段 1：排雷与脚手架
- [x] **Step 1**（`wyleeyuan@gmail.com`）：配置双端打包（React 外部化共享）与 `cordis.patch.yml`，在 `dsh --profile web` 跑通 `conversation.chat.markdown.fence` 最小卡片挂载 PoC
- [x] **Step 2**（`whiplash2026@gmail.com`）：定稿 `ChartSpec` 极简 JSON 协议、严格白名单校验器与非法字段清洗规则，补全边界单测

### 阶段 2：核心双线并行
- [x] **Step 3**（`wyleeyuan@gmail.com`）：实现 `ChartSpec → ECharts Option` 编译器（固化类 GPT 配色、圆角、网格、Tooltip 与深浅色主题）及快照单测
- [x] **Step 4**（`whiplash2026@gmail.com`）：封装前端 ECharts 渲染组件（流式骨架屏占位、闭合后按需渲染、自适应尺寸、解析失败无损降级回源码）
  - 已在真实会话中确认 `chart` 围栏渲染出图。流式骨架屏与深色主题在 Step 8 的实机回归里确认；非法内容降级与自适应缩放在 Node 里验证（见 DEV_LOG `[Step 8]`）

### 阶段 3：类 GPT 交互打磨
- [x] **Step 5**（`wyleeyuan@gmail.com`）：实现图表卡片顶部交互工具栏（前端本地切换柱/折/面积/饼图、切换数据表/源码视图、全屏预览、导出 PNG/SVG）并接入宿主主题服务订阅（`ctx.theme` + `theme/change`）
- [x] **Step 6**（`whiplash2026@gmail.com`）：实现 `src/host/` 宿主插件，注入精简系统提示词 / Skill，引导模型稳定输出 ````chart` 代码块
  - 已在真实会话中确认：用户未提及 `chart`，模型自己输出了 `chart` 围栏并渲染出图。触发的另一半（不该出图时是否不出）在 Step 8 的实机回归里验证过一轮，并修掉了一个「三个数也出图」的问题；每条只跑过一次，稳定性见 DEV_LOG `[Step 8]`

### 阶段 4：增强与联调
- [x] **Step 7**（`wyleeyuan@gmail.com`）：Markdown 表格一键转交互图表（支持对话中普通 Markdown 表格一键展开交互图表 + `chart` 围栏内 Markdown 表格直接解析）及 Web / Desktop 明暗主题细节对齐
- [x] **Step 7.5**（`wyleeyuan@gmail.com`）：新增声明式交互概念流程图（`flow` / `interactive-flow` 围栏），支持零依赖拓扑分层排版、点击节点查看概念详解、「上一步 / 下一步」逐步高亮讲解、横/纵向切换、深浅色同步、全屏预览与 PNG/SVG 导出，并在宿主提示词补充双轨出图引导
- [x] **Step 8**（`whiplash2026@gmail.com`）：整理演示 Prompt 集与端到端回归测试（覆盖数据图表 `chart` 与交互流程图 `flow`），联调流式出图并补齐边界修复
  - 已完成：`flow` 边界实测、可在 Node 里验证的回归（`tests/step8-regression.test.mjs`，17 条）、演示 Prompt 集（`docs/DEMO_PROMPTS.md`，19 条）。
  - **实机回归 19 条全部通过**。过程中发现并修了一个问题：**N3 首轮失败**——只有三个数、用户只要求「列一下」，模型仍画了柱状图；给提示词加「每个系列至少四个数据点」和「只要求列出不等于要图」后复测通过，恰好四个点的用例没有被误伤。E3、V2 两条的预期描述原本写错了，已更正。
  - 局限：每条只跑过一次（N3 两次），最后一轮只有概括性确认、没有逐条截图。【模型】条目不代表换一种问法也稳定。详见 DEV_LOG `[Step 8]`

### 阶段 5：文档与交付
- [x] **Step 9**（`wyleeyuan@gmail.com`）：完成 `dsh` Web 与 Desktop 实机安装验证、录制演示截图/录屏、补齐安装复现文档
  - 已支持直接填入 GitHub 仓库链接免构建安装（`package.json` `prepare` + 预编译 `dist/`），并在 Desktop `0.2.2-rc.5` 实机通过 GitHub URL 安装验证；4 项核心演示（双系列柱状图、HTTP 缓存交互流程图、市场份额饼图、Markdown 表格一键转折线图）均已实机生成并导出矢量 SVG 归档至 `docs/assets/`，同步更新 `README.md` 安装复现与效果展示。
- [x] **Step 10**（`whiplash2026@gmail.com`）：整理架构说明、AI 协作审查记录（对 AI 建议的检查与修正）与最终发布检查
  - 已完成：`docs/ARCHITECTURE.md`（三层结构、信任边界、宿主契约、构建安装、测试策略、已知局限）、`docs/AI_REVIEW.md`（从开发记录归纳出六种反复出现的模式）。
  - **发布检查逐项实测**，不采信提交信息里的结论：`dist/` 与 `src/` 逐字节一致；成员 A 在 Step 9 对 `flow` 的两处修复在边界输入上成立；三条安装路径（GitHub 链接安装成功；克隆后 `npm install` 成功且产物一致；克隆后 `npm install --omit=dev` **失败**，为已知限制）；README 对宿主契约的说法与构建产物一致。
  - **发现并修复一个缺陷**：`chart` 的系列数上限在清洗之前应用，前 24 个系列里的非法项会占掉名额，极端情况下整张图被拒绝而模型其实给了可画的数据。这是成员 B 本人在 Step 2 写的代码。修复后与修复前的构建逐项对比，对演示集涉及的全部输入零差异，所以 Step 8 的实机结论仍然成立。
  - **4 个已知问题没有修**，列在 `docs/ARCHITECTURE.md` 第八节和 `README.md`。详见 DEV_LOG `[Step 10]`

**路线图 10 步全部完成。**
