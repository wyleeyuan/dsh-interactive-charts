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
| `wyleeyuan@gmail.com` | Step 1、Step 3、Step 5、Step 7、Step 7.5（声明式交互流程图 `flow`：协议校验、拓扑分层排版、点击节点详解、逐步高亮讲解、横/纵向切换、全屏/导出与宿主提示词引导）已完成并推送至 `main`，61/61 测试通过 | 等待 Step 8 合入 | Step 9：Web/Desktop 实机安装验证、录制演示与复现文档 | 无 |
| `whiplash2026@gmail.com` | Step 2 已推送 `bbbfdfe`；Step 4 已推送 `626d5f4`；Step 6 已推送 `07e5687`，实机确认模型在未被提及 `chart` 的情况下**自己**输出了 `chart` 围栏；Step 8 的可自动化部分已推送 `5936a4f`（`flow` 边界实测、回归测试、演示 Prompt 集）；实机回归第一轮发现 N3 不该出图却出了图，提示词已收紧并推送，复测通过，78/78 测试通过 | Step 8 的实机回归（19 条里跑过 5 条：C1、C2、E1、E3、N3） | 跑完其余 14 条，先跑 F1–F3（`flow` 还从未在真实会话里验证过）；完成后进入 Step 10 | 无。实机回归需要成员 B 在 Desktop 上手动执行，每条新开会话 |

## 三、5 阶段 10 步开发路线图

### 阶段 1：排雷与脚手架
- [x] **Step 1**（`wyleeyuan@gmail.com`）：配置双端打包（React 外部化共享）与 `cordis.patch.yml`，在 `dsh --profile web` 跑通 `conversation.chat.markdown.fence` 最小卡片挂载 PoC
- [x] **Step 2**（`whiplash2026@gmail.com`）：定稿 `ChartSpec` 极简 JSON 协议、严格白名单校验器与非法字段清洗规则，补全边界单测

### 阶段 2：核心双线并行
- [x] **Step 3**（`wyleeyuan@gmail.com`）：实现 `ChartSpec → ECharts Option` 编译器（固化类 GPT 配色、圆角、网格、Tooltip 与深浅色主题）及快照单测
- [x] **Step 4**（`whiplash2026@gmail.com`）：封装前端 ECharts 渲染组件（流式骨架屏占位、闭合后按需渲染、自适应尺寸、解析失败无损降级回源码）
  - 已在真实会话中确认 `chart` 围栏渲染出图。骨架屏、非法内容降级、深色主题在实机上**尚未逐项确认**，留给 Step 8 的端到端回归；详见 DEV_LOG `[Step 4]`

### 阶段 3：类 GPT 交互打磨
- [x] **Step 5**（`wyleeyuan@gmail.com`）：实现图表卡片顶部交互工具栏（前端本地切换柱/折/面积/饼图、切换数据表/源码视图、全屏预览、导出 PNG/SVG）并接入宿主主题服务订阅（`ctx.theme` + `theme/change`）
- [x] **Step 6**（`whiplash2026@gmail.com`）：实现 `src/host/` 宿主插件，注入精简系统提示词 / Skill，引导模型稳定输出 ````chart` 代码块
  - 已在真实会话中确认一次：用户未提及 `chart`，模型自己输出了 `chart` 围栏并渲染出图。**触发的稳定性尚未验证**（不该出图时是否不出、数据不适合画图时是否改用表格），留给 Step 8 的端到端回归；详见 DEV_LOG `[Step 6]`

### 阶段 4：增强与联调
- [x] **Step 7**（`wyleeyuan@gmail.com`）：Markdown 表格一键转交互图表（支持对话中普通 Markdown 表格一键展开交互图表 + `chart` 围栏内 Markdown 表格直接解析）及 Web / Desktop 明暗主题细节对齐
- [x] **Step 7.5**（`wyleeyuan@gmail.com`）：新增声明式交互概念流程图（`flow` / `interactive-flow` 围栏），支持零依赖拓扑分层排版、点击节点查看概念详解、「上一步 / 下一步」逐步高亮讲解、横/纵向切换、深浅色同步、全屏预览与 PNG/SVG 导出，并在宿主提示词补充双轨出图引导
- [ ] **Step 8**（`whiplash2026@gmail.com`）：整理演示 Prompt 集与端到端回归测试（覆盖数据图表 `chart` 与交互流程图 `flow`），联调流式出图并补齐边界修复
  - 已完成：`flow` 边界实测、可在 Node 里验证的回归（`tests/step8-regression.test.mjs`，17 条）、演示 Prompt 集（`docs/DEMO_PROMPTS.md`）。
  - 实机回归进行中：19 条里跑过 5 条。**N3 首轮失败**——只有三个数、用户只要求「列一下」，模型仍画了柱状图；给提示词加「每个系列至少四个数据点」和「只要求列出不等于要图」后复测通过。C1、C2、E1、E3 通过（E3 原预期描述写错了，已更正）。其余 14 条未跑，跑完后再勾选。详见 DEV_LOG `[Step 8]`

### 阶段 5：文档与交付
- [ ] **Step 9**（`wyleeyuan@gmail.com`）：完成 `dsh` Web 与 Desktop 实机安装验证、录制演示截图/录屏、补齐安装复现文档
- [ ] **Step 10**（`whiplash2026@gmail.com`）：整理架构说明、AI 协作审查记录（对 AI 建议的检查与修正）与最终发布检查
