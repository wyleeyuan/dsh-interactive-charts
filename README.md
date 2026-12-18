# dsh-interactive-charts

面向 DeepSeek Harness（`dsh` Web / Desktop）的双轨交互可视化插件，目标复刻 ChatGPT 网页端的交互图表与概念讲解体验：模型只需输出极简声明式 JSON 协议，前端负责自动排版、审美兜底、流式占位与本地零延迟交互。

## 设计动机与生态定位

参考社区已有的通用组件插件（如 `dsh-genui` 提供 30 余种通用交互组件与事件回传），本插件聚焦日常使用智能体时最高频的**数据对比**与**概念/流程讲解**场景，采取更轻量的「极简协议 + 前端兜底」路线：模型无需编写 ECharts 配置或手绘 SVG，也不必为切换图型/查看表格再次消耗多轮对话，同时支持把普通 Markdown 数值表格一键转为交互图表，且任意格式异常均可无损退回原始代码块。

## 核心能力

- **数据图表轨（`chart` / `interactive-chart`）**：支持 `bar` / `line` / `area` / `pie` 四类图表，顶部工具栏支持前端本地切换图型、切换数据表/源码视图、全屏预览、导出 2x PNG 与离屏矢量 SVG，并支持对话内普通 Markdown 数值表格一键转为交互图表。
- **概念流程图轨（`flow` / `interactive-flow`）**：零外部依赖的拓扑分层布局与交互式 SVG 渲染，支持条件分支、跨层拱弧与虚线回边绕行、横向/纵向即时切换、点击任意节点查看概念详解以及「上一步 / 下一步」分步高亮讲解。
- **安全与主题兜底（`src/schema/` + `src/client/`）**：严格白名单校验与超限截断、纯 JSON 安全 ECharts 编译、流式骨架屏占位、解析异常无损降级回源码，实时订阅宿主明暗主题服务。
- **宿主提示词引导（`src/host/`）**：通过 `ctx.systemPrompt.section()` 注入精简双轨提示词（`order: 8000`、`interpolate: false`），保守触发：比数值用 `chart`，讲概念/流程用 `flow`，非必要场景保持静默。

## 目录结构

```text
dsh-interactive-charts/
├── src/
│   ├── schema/   # ChartSpec / FlowSpec 协议、白名单清洗、表格解析、ECharts 编译与流程图排版
│   ├── client/   # Web/Desktop 前端 Fence 槽位插件、交互卡片、表格增强与导出
│   └── host/     # Node 侧系统提示词注入与宿主入口
├── tests/        # 79 项自动化单测与回归测试（含真实 ECharts SSR 与客户端沙箱）
├── docs/
│   ├── PROGRESS.md      # 进度总览（成员分工、当前快照、开发路线图）
│   ├── DEV_LOG.md       # 开发与交接记录（实现思路、实测数据与 AI 协作审查）
│   ├── ARCHITECTURE.md  # 架构说明：三层结构、信任边界、构建安装、测试策略与已知局限
│   ├── AI_REVIEW.md     # AI 协作审查记录：对 AI 建议的检查、推翻与归纳
│   ├── DEMO_PROMPTS.md  # 19 条端到端回归与演示 Prompt 清单
│   └── assets/          # DeepSeek Harness Desktop 实机导出效果展示（SVG）
├── dist/         # 预编译产物（支持通过 GitHub 仓库链接免构建直接安装）
├── cordis.patch.yml
├── package.json
└── tsconfig.json
```

## 实机演示效果（DeepSeek Harness Desktop `0.2.2-rc.5`）

以下 4 张矢量图均由插件在 DeepSeek Harness Desktop 真实对话中自动生成并通过内置工具栏一键导出为 SVG：

### 1. 双系列柱状图（`chart` 围栏自动触发）
![云服务 vs 企业版季度营收对比](./docs/assets/demo-bar-revenue.svg)

### 2. 交互概念流程图（`flow` 围栏自动触发）
![HTTP 缓存查找流程](./docs/assets/demo-flow-http-cache.svg)

### 3. 环形占比图（`chart` 围栏自动触发）
![市场份额占比](./docs/assets/demo-pie-market-share.svg)

### 4. Markdown 表格一键转交互折线图（表格增强器）
![过去 6 个月接口 P95 响应时间](./docs/assets/demo-table-to-chart-p95.svg)

## 构建与测试

环境要求：Node.js `>= 22.0.0`。

```bash
npm install
npm run typecheck
npm run build
npm test
```

## 安装与复现（DeepSeek Harness `0.2.2-rc.5`）

### 方式一：Desktop 客户端（推荐）

支持以下任一安装来源：
- **GitHub 仓库链接（零构建直接装）**：打开 **DeepSeek Harness Desktop** → 左侧 **Plugins → Add plugin** → 填入 `https://github.com/wyleeyuan/dsh-interactive-charts`（仓库已内置预编译 `dist/` 与 `prepare` 脚本）。
- **本地开发目录**：先执行 `npm run build`，再在 **Plugins → Add plugin** 选择本仓库根目录路径。

重启客户端后，确认 `dsh-interactive-charts` 下 `interactive-charts` 状态为 **Running**；新开会话，参照 [docs/DEMO_PROMPTS.md](./docs/DEMO_PROMPTS.md) 输入日常问题（无需提及 `chart` 或 `flow`）即可验证自动出图与交互功能。

### 方式二：Web 模式（CLI 隔离验证）

CLI 调试统一使用 `--profile web`（`desktop` profile 由 Electron 桌面端独占管理）：

```bash
DSH_BIN="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"

# 1. 安装本地插件目录到 web profile
"$DSH_BIN" plugin --profile web add "$(pwd)"

# 2. 核查配置树已自动注入 interactive-charts 层
"$DSH_BIN" --profile web --dump-config | grep -A 3 "interactive-charts"

# 3. 启动 Web 服务
"$DSH_BIN" web --port 3456
```

> 每次修改源码后只需重新执行 `npm run build` 并重启 `dsh` 即可加载最新构建产物。
>
> **`dist/` 已纳入 Git 跟踪**（用户从 GitHub 链接安装时拿到的就是它）。所以改了 `src/` 下任何文件，提交前必须 `npm run build`。判断方法：构建之后 `git status` 应该是空的。

## 已知局限

以下各项都在 [架构说明](./docs/ARCHITECTURE.md) 里有详细描述，这里只列出会影响使用的那几条：

- **`flow` 围栏里节点缺少 `id` 时会被静默丢弃**，连它的连线一起。缺少 `label` 则会回退用 `id`（不会丢）。
- **`flow` 超过 20 个节点会被静默截断**，没有任何提示。
- **`chart` 里 `data` 的非数值项、`xAxis` 里的非字符串项会被静默删除**，后面的数据会错位到前一个类目下。提示词里已经明确告诉模型不要这么写。
- 克隆仓库后用 `npm install --omit=dev` 安装会失败（`prepare` 脚本找不到构建工具）。用普通的 `npm install`，或直接从 GitHub 链接安装。

## 更多文档

- [架构说明](./docs/ARCHITECTURE.md)：三层结构与数据流、信任边界、宿主契约、构建与安装、测试策略
- [AI 协作审查记录](./docs/AI_REVIEW.md)：开发中对 AI 建议的检查与修正，归纳出的六种模式
- [演示 Prompt 集](./docs/DEMO_PROMPTS.md)：19 条端到端回归清单，改动提示词或清洗规则后按它重跑
- [开发与交接记录](./docs/DEV_LOG.md) · [进度总览](./docs/PROGRESS.md)
