# dsh-interactive-charts 开发与交接记录

> 用途：按步骤详细记录「这一步是怎么完成的、踩了什么坑、怎么验证的、下一位接手要注意什么」，配合 [进度总览（PROGRESS.md）](./PROGRESS.md) 实现无痛交接。
> 约定：不使用真实姓名，统一以 Git 邮箱标识成员；新记录追加在最上方（倒序）。

## 记录模板（每完成一步复制填写）

```markdown
## [Step X] 简短标题
- **日期**：YYYY-MM-DD
- **成员**：`<git-email>`
- **提交**：`<short-sha>`
- **如何完成（实现思路与关键决策）**：
  - ...
- **涉及文件**：
  - `...`
- **验证方式与结果**：
  - 命令：`...` → 结果：`...`
- **AI 建议检查与修正**（如使用 AI 辅助）：
  - ...
- **交接提醒（给下一位）**：
  - ...
```

## [Step 1] 双端打包与 `conversation.chat.markdown.fence` 最小挂载 PoC
- **日期**：2026-12-10
- **成员**：`wyleeyuan@gmail.com`
- **提交**：`feat(client): add dual-entry build and markdown fence PoC`（已推送至 `origin/main`）
- **如何完成（实现思路与关键决策）**：
  - 核查本机 DeepSeek Harness Desktop `0.2.2-rc.5` 内置模块源码，确认了三项关键真实契约：
    1. 客户端插件 `./client` 并非裸 ESM，而是通过 `window.__ModuleLoader__.load({ id, factory: (require) => { ... return module.exports; } })` 注册的 Lazy CJS 模块，宿主通过 `require("react")` 和 `require("react/jsx-runtime")` 注入共享 React 单例；
    2. `package.json` 的 `dsh.client` 需声明 `platform: "web"` 及 `inject: ["@deepseek-ai/dsh-client-ui-renderer", "@deepseek-ai/dsh-client-ui-chat"]`（其中 `ctx.slots` 由 `dsh-client-ui-renderer` 提供）；
    3. 代码块接管方式为 `ctx.slots.inject("conversation.chat.markdown.fence", () => ctx.slots.register({ name, key, id }, Component))`，组件接收 `{ lang, code, streaming, children }`，异常时直接返回 `children` 即可无损降级回默认 `FenceCodeBlock`。
  - 编写 `scripts/build.mjs`（基于 `esbuild`）：Host 端输出 ESM `dist/host/index.js`，Client 端将 `react`、`react-dom`、`react/jsx-runtime` 外部化并包裹 `window.__ModuleLoader__.load(...)` 输出 `dist/client/client.js`。
  - 实现最小 PoC 组件 `src/client/ChartFenceCard.tsx` 与入口 `src/client/index.tsx`：同时注册 `chart` 与 `interactive-chart` 两个围栏语言，覆盖流式占位、合法 JSON 卡片预览（含 `useState` 源码/卡片切换）和非法 JSON 优雅降级。
  - 配置 `cordis.patch.yml` 自动插入 `interactive-charts` 行，并补充自动化单测 `tests/step1-poc.test.mjs`。
- **涉及文件**：
  - `package.json`、`package-lock.json`、`cordis.patch.yml`
  - `scripts/build.mjs`
  - `src/client/index.tsx`、`src/client/ChartFenceCard.tsx`（移除旧占位 `src/client/index.ts`、`tests/.gitkeep`）
  - `tests/step1-poc.test.mjs`
  - `docs/PROGRESS.md`、`docs/DEV_LOG.md`
- **验证方式与结果**：
  - `npm run build` → 通过（生成 `dist/host/index.js` 与 `dist/client/client.js`）
  - `npm run typecheck` → 通过（`tsc --noEmit` 退出 0）
  - `npm test` → **2/2 通过**（验证 `window.__ModuleLoader__.load` 注册、React 外部化共享、`chart`/`interactive-chart` 槽位注册、streaming/ready/fallback 三态行为及 Host 入口）
  - 隔离 `DSH_HOME` 实测桌面版内置 `dsh 0.2.2-rc.5 --profile web --dump-config` → 正确识别并输出 `- id: interactive-charts` / `name: dsh-interactive-charts`
- **AI 建议检查与修正**：
  - 初版预期用普通 ESM 打包 `./client`，核查 `dsh 0.2.2-rc.5` 源码后修正为 `window.__ModuleLoader__.load` 的 Lazy CJS 封装格式，避免了浏览器端无法加载或双 React 实例报错的隐患。
  - `vm.runInNewContext` 测试中跨 realm 数组原型比对失败，修正为 `Array.from(exportsObj.inject)` 校验。
- **交接提醒（给下一位 `whiplash2026@gmail.com`）**：
  - Step 1 前端挂载与打包骨架已稳定，你可直接按 Step 2 专注完善 `src/schema/`（`ChartSpec` 类型、白名单校验器与清洗规则）和配套单测，不触碰 `src/client/`。
  - 后续 Step 4 前端会直接消费你在 Step 2/3 导出的校验与编译函数。

## [Step 0] 仓库初始化与协作规范建立
- **日期**：2026-12-10
- **成员**：`wyleeyuan@gmail.com`
- **提交**：`c0575aa`（及本次文档拆分提交）
- **如何完成（实现思路与关键决策）**：
  - 调研了 GitHub 上已有的 `dsh` 图表插件生态（`dsh-echarts`、`dsh-genui`、`dsh-mermaid-codex` 等），确定走差异化路线：**挂载官方 `conversation.chat.markdown.fence` 槽位（不依赖 DOM 选择器）+ 极简声明式 `ChartSpec` + 前端审美兜底与本地交互切换**。
  - 按 `dsh` Web/Desktop 双入口插件规范搭建了初始目录：`.`（Node 宿主侧 `src/host/`）与 `./client`（Web 前端侧 `src/client/`），并单独抽出纯 TypeScript 的 `src/schema/` 作为两人之间的契约与编译层，物理隔离目录减少合并冲突。
  - 创建 GitHub 公开仓库 `wyleeyuan/dsh-interactive-charts`，绑定 SSH `origin` 并推送 `main`。
  - 将协作文档拆分为 `docs/PROGRESS.md`（进度总览）和 `docs/DEV_LOG.md`（开发过程与交接记录），统一用 Git 邮箱标识成员（`wyleeyuan@gmail.com` / `whiplash2026@gmail.com`）。
- **涉及文件**：
  - `package.json`、`tsconfig.json`、`cordis.patch.yml`、`.gitignore`、`README.md`
  - `src/schema/index.ts`、`src/host/index.ts`、`src/client/index.ts`
  - `docs/PROGRESS.md`、`docs/DEV_LOG.md`
- **验证方式与结果**：
  - 核查本机 DeepSeek Harness Desktop `0.2.2-rc.5`（`/Applications/DeepSeek Harness.app`）内置 CLI `/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh --version` → 输出 `0.2.2-rc.5`；实测发现 `--profile desktop` 由 Electron 独占管理，CLI 调试统一使用 `--profile web`。
  - `git status` & `git show-ref` → `main` 与 `origin/main` 同步指向 `c0575aa`。
- **交接提醒（给下一位 `whiplash2026@gmail.com`）**：
  - 接受 GitHub 协作者邀请后直接 `git clone` 仓库即可开始 **Step 2**。
  - `src/schema/index.ts` 目前仅为初始类型草案（`bar` / `line` / `area` / `pie`），Step 2 定稿完整 `ChartSpec` 与白名单校验器时，请同步在本文档说明最终字段约定，便于 Step 4 前端直接对接。
