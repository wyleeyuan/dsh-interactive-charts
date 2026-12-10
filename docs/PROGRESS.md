# dsh-interactive-charts 开发进度与协作文档

> 协作约定：本文档不使用真实姓名，统一以 Git 邮箱标识成员。每次提交代码后同步更新「当前进度快照」与「交接日志」。

## 一、成员与目录分工

| 成员（Git 邮箱） | 角色与主攻方向 | 主要负责目录 / 文件 |
| --- | --- | --- |
| `wyleeyuan@gmail.com` | 成员 A：前端渲染与交互体验 | `src/client/`、`cordis.patch.yml`、前端构建与组件测试 |
| `<collaborator@example.com>` | 成员 B：Spec 编译层与宿主引导 | `src/schema/`、`src/host/`、单测与提示词/文档验收 |

> 注：第二位成员加入后，请将 `<collaborator@example.com>` 替换为实际 `git config user.email`。

## 二、当前进度快照

| 成员（Git 邮箱） | 当前已完成 | 正在进行 | 下一步计划 | 阻塞项 |
| --- | --- | --- | --- | --- |
| `wyleeyuan@gmail.com` | 仓库骨架与协作进度文档初始化 | 建 GitHub 远程仓库并推送初始骨架 | Step 1：配置双端打包并跑通 `conversation.chat.markdown.fence` 最小挂载 PoC | 无 |
| `<collaborator@example.com>` | 待克隆仓库并接入协作者 | — | Step 2：定稿 `ChartSpec` 极简协议、白名单校验器与清洗单测 | 待接受 GitHub 协作者邀请 |

## 三、5 阶段 10 步开发路线图

### 阶段 1：排雷与脚手架
- [ ] **Step 1**（`wyleeyuan@gmail.com`）：配置双端打包（React 外部化共享）与 `cordis.patch.yml`，在 `dsh --profile web` 跑通 `conversation.chat.markdown.fence` 最小卡片挂载 PoC
- [ ] **Step 2**（`<collaborator@example.com>`）：定稿 `ChartSpec` 极简 JSON 协议、严格白名单校验器与非法字段清洗规则，补全边界单测

### 阶段 2：核心双线并行
- [ ] **Step 3**（`<collaborator@example.com>`）：实现 `ChartSpec → ECharts Option` 编译器（固化类 GPT 配色、圆角、网格、Tooltip 与深浅色主题）及快照单测
- [ ] **Step 4**（`wyleeyuan@gmail.com`）：封装前端 ECharts 渲染组件（流式骨架屏占位、闭合后按需渲染、自适应尺寸、解析失败无损降级回源码）

### 阶段 3：类 GPT 交互打磨
- [ ] **Step 5**（`wyleeyuan@gmail.com`）：实现图表卡片顶部交互工具栏（前端本地切换柱/折/面积/饼图、切换数据表/源码视图、全屏预览、导出 PNG/SVG）
- [ ] **Step 6**（`<collaborator@example.com>`）：实现 `src/host/` 宿主插件，注入精简系统提示词 / Skill，引导模型稳定输出 ````chart` 代码块

### 阶段 4：增强与联调
- [ ] **Step 7**（`wyleeyuan@gmail.com`）：Markdown 表格一键转交互图表（可选加分）及 Web / Desktop 明暗主题细节对齐
- [ ] **Step 8**（`<collaborator@example.com>`）：整理演示 Prompt 集与端到端回归测试，联调流式出图并补齐边界修复

### 阶段 5：文档与交付
- [ ] **Step 9**（`wyleeyuan@gmail.com`）：完成 `dsh` Web 与 Desktop 实机安装验证、录制演示截图/录屏、补齐安装复现文档
- [ ] **Step 10**（`<collaborator@example.com>`）：整理架构说明、AI 协作审查记录（对 AI 建议的检查与修正）与最终发布检查

## 四、交接与变更日志

### 2026-12-10 · `wyleeyuan@gmail.com`
- **已完成**：初始化 `dsh-interactive-charts` 仓库目录、`package.json`（双入口 `.` 与 `./client`）、`tsconfig.json`、`cordis.patch.yml`、`README.md`、`src/{schema,host,client}/index.ts` 与本进度文档。
- **下一步**：建立 GitHub 远程仓库并推送初始骨架；随后启动 Step 1（最小 `fence` 挂载 PoC）。
- **交接提醒**：`src/schema/index.ts` 目前为初始字段草案，成员 B 在 Step 2 可按需要完善并在本日志同步最终契约。
