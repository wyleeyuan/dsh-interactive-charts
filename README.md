# dsh-interactive-charts

面向 DeepSeek Harness（`dsh` Web / Desktop）的交互式图表渲染插件，目标复刻 ChatGPT 网页端的交互图表体验：模型只需输出极简声明式图表规格（Chart Spec），前端负责审美兜底、流式占位与本地零延迟交互。

## 核心设计

- **极简声明式 Spec（`src/schema/`）**：模型只输出图表类型、标题、轴定义与数据系列，不裸写复杂 ECharts JSON；编译层内置类 GPT 的配色、圆角、网格、Tooltip 与深浅色主题，并做严格白名单安全清洗。
- **Web 渲染与交互层（`src/client/`）**：挂载 `dsh` 官方 `conversation.chat.markdown.fence` 槽位，流式阶段展示骨架屏，完成后渲染交互图表，支持前端本地切换图表类型（柱状/折线/面积/饼图）、查看数据表/源码、全屏预览与导出 PNG/SVG，解析异常无损降级回源码。
- **Node 宿主引导层（`src/host/`）**：注入精简系统提示词 / Skill，引导模型在合适场景输出规范的 `chart` 代码块。

## 目录结构

```text
dsh-interactive-charts/
├── src/
│   ├── schema/   # Chart Spec 类型、校验器、安全清洗与 ECharts 编译器（纯 TS）
│   ├── client/   # Web/Desktop 前端 Fence 槽位插件与交互式图表卡片
│   └── host/     # Node 侧提示词引导与宿主入口
├── tests/        # 单元测试与集成测试
├── docs/
│   ├── PROGRESS.md  # 进度总览（成员分工、当前快照、10 步路线图）
│   └── DEV_LOG.md   # 开发与交接记录（每步实现思路、验证结果与交接提醒）
├── cordis.patch.yml
├── package.json
└── tsconfig.json
```

## 本机环境基线

- **DeepSeek Harness Desktop**：`0.2.2-rc.5`（`/Applications/DeepSeek Harness.app`）
- **内置 CLI**：`/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh`
- **内置运行时**：Node `24.21.0` / pnpm `11.28.5`（本机命令行另含 Node `v22.23.5`）

> 注：CLI 调试使用 `--profile web`（`desktop` profile 由 Electron 桌面端独占管理）。
