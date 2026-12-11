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

## [Step 3] `ChartSpec → ECharts Option` 编译器与类 GPT 视觉主题
- **日期**：2026-12-11
- **成员**：`wyleeyuan@gmail.com`
- **提交**：`feat(schema): add GPT-style ECharts option compiler and theme tokens`（已推送至 `origin/main`）
- **如何完成（实现思路与关键决策）**：
  - 新增 `src/schema/theme.ts`：导出 `CHART_THEMES`（`'light' | 'dark'`）与 `getChartThemeTokens(theme)`，固化类 GPT 网页端 8 色低饱和配色板以及深浅色下的坐标轴、虚线网格、Tooltip 背景/边框/文字和饼图描边语义 Token。
  - 新增 `src/schema/compile.ts`：实现纯函数 `compileChartSpec(spec, options?)`，保持零外部依赖且产出 100% 纯 JSON-serializable ECharts Option（无函数回调、强制 `tooltip.renderMode: 'richText'` 防 XSS）：
    - 支持 `bar`（圆角柱形、最大宽度 36、可选堆叠）、`line`（柔和曲线 `smooth: 0.25`、单点显标）、`area`（渐变半透明填充、可选堆叠）、`pie`（现代环形 `['42%', '70%']` + 切片圆角；单系列按 `xAxis` 配对，多系列切饼图自动按系列总量聚合）；
    - 预留 `typeOverride` 参数供 Step 5 前端本地零延迟切换图表类型（非法值自动回退 `spec.type`），复用 Step 2 的 `CHART_TYPES` 常量；
    - 缺失/不足的 `xAxis` 自动补全 `#1, #2...`；默认由外层卡片渲染标题（`includeTitle` 可选开启）。
  - 在 `src/schema/index.ts` 统一再导出 `compileChartSpec`、`getChartThemeTokens`、`CHART_THEMES` 及相关类型，自动随 `dist/schema/index.js` 输出。
  - 新增 `tests/step3-compile.test.mjs`（6 组单测）覆盖四类图表、堆叠、双主题、`typeOverride`、缺失 `xAxis`、`includeTitle` 与纯 JSON 安全不变量。
- **涉及文件**：
  - `src/schema/theme.ts`（新增）、`src/schema/compile.ts`（新增）、`src/schema/index.ts`
  - `tests/step3-compile.test.mjs`（新增）
  - `docs/PROGRESS.md`、`docs/DEV_LOG.md`
- **验证方式与结果**：
  - `npm run build` → 通过（`dist/host/index.js`、`dist/schema/index.js`、`dist/client/client.js`）
  - `npm run typecheck` → 通过（`tsc --noEmit` 退出 0）
  - `npm test` → **24/24 通过**（Step 1 的 2 条 + Step 2 的 16 条 + Step 3 新增 6 条）
- **交接提醒（给下一位 `whiplash2026@gmail.com` 接手 Step 4）**：
  - Step 4 请在 `src/client/` 中引入 `echarts` 并升级 `ChartFenceCard.tsx`：将临时解析替换为 `parseChartSpec`，通过 `compileChartSpec(spec, { theme })` 生成配置并交给 `echartsInstance.setOption(option, true)`，补齐流式骨架屏、容器 `ResizeObserver` 自适应与解析失败降级回 `children`。
  - Step 5 后续本地切换图表类型只需传入 `{ theme, typeOverride: activeType }` 即可重编译，无需修改原始 `ChartSpec`。

## [Step 2] `ChartSpec` 协议定稿、白名单校验器与清洗规则
- **日期**：2026-12-10
- **成员**：`whiplash2026@gmail.com`
- **提交**：`feat(schema): finalize ChartSpec protocol with whitelist validator and sanitizer`（本地提交于 `main`，待推送至 `origin/main`）
- **如何完成（实现思路与关键决策）**：
  - 在 Step 0 草案基础上定稿协议：字段保持 `type` / `series` 必填，`title` / `subtitle` / `xAxis` / `unit` / `stacked` 可选，另导出协议元数据 `CHART_TYPES` 与 `CHART_SPEC_LIMITS`（`maxSeries=24`、`maxDataPoints=2400`、`maxStringLength=200`），供 Step 6 提示词与 Step 3 编译器直接复用。
  - 校验与清洗拆为两层：`parseChartSpec(raw: string)` 面向流式场景（JSON.parse 永不抛出，失败返回 `ChartSpecParseError`，`stage` 区分 `'json'` 语法错误与 `'shape'` 结构错误，便于前端降级与 Step 8 回归排查）；核心 `sanitizeChartSpec(input: unknown)` 做递归白名单深拷贝。
  - 清洗语义采取「结构非法 → 整体 `null`（前端降级回源码）；字段级问题 → 容错剔除/截断」的双轨策略（类 GPT 兜底体验）：未知字段（含 `series` 项内嵌套）静默剔除、可选字段类型不符视为缺失、`data` 中非有限数值剔除、`xAxis` 非字符串项剔除、超上限截断；`__proto__` / `constructor` / `prototype` 键防御原型污染；返回值与输入零共享引用。
  - 构建层为 `src/schema/index.ts` 新增第三个 esbuild 入口（`platform: 'neutral'`、ESM、`target: es2022`），产出 `dist/schema/index.js`，并在 `package.json` `exports` 补 `./schema` 子路径，host / client / 测试三端可直接消费。
- **最终字段约定（给 Step 4 前端对接）**：
  - 消费入口：`import { parseChartSpec } from './schema'`（或 `dist/schema/index.js`）；流式期间不要解析，`streaming === false` 后调用，`result.ok === false` 时返回 `children` 降级（与现有 PoC 行为一致），`result.error.stage` 可用于日志区分 `json` / `shape` 失败。
  - `sanitizeChartSpec` 保证：返回的 `ChartSpec` 只含白名单字段、`data` 全为有限数字、字符串不超 200 字符、系列数 ≤ 24、点数 ≤ 2400，可不经二次校验直接进 Step 3 编译器。
- **涉及文件**：
  - `src/schema/index.ts`、`src/schema/validate.ts`（新增）
  - `scripts/build.mjs`、`package.json`
  - `tests/step2-schema.test.mjs`（新增，16 个用例）
  - `docs/PROGRESS.md`、`docs/DEV_LOG.md`
- **验证方式与结果**：
  - `npm run build` → 通过（新增产出 `dist/schema/index.js`）
  - `npm run typecheck` → 通过（`tsc --noEmit` 退出 0）
  - `npm test` → **18/18 通过**（Step 1 的 2 个用例无回归 + Step 2 新增 16 个：合法/非法 JSON、`stage` 区分、枚举校验、未知字段剔除、类型不符视为缺失、非数值过滤、系列非法边界、`xAxis` 混合清洗、超限截断、原型污染、深拷贝无共享引用、对抗输入永不抛出）
- **AI 建议检查与修正**（如使用 AI 辅助）：
  - 初版 `index.ts` 中 `ChartSpecParseResult` 直接引用了 `validate.ts` 的类名，`tsc` 报 TS2304（类型声明先于值导出）；修正为 `import('./validate.js').ChartSpecParseError` 内联类型引用。
  - 初版单测共享可变的 `minimalSpec` 字面量，原型污染用例被深拷贝用例的变异操作顺序污染导致偶发失败；修正为 `makeMinimalSpec()` 工厂函数，每次断言取全新对象。
  - 初版预期把纯空白字符串 `' '` 视为非法标签剔除，复查后确认协议不携带 `trim` 语义（与超长截断语义一致），修正测试预期为保留 whitespace、仅剔除空字符串 `''`。
- **交接提醒（给下一位 `wyleeyuan@gmail.com`）**：
  - Step 4 前端可将 `ChartFenceCard.tsx` 内的 `tryParsePreviewSpec` 临时桩替换为 `parseChartSpec`（接口已按其现有降级行为设计），`spec` 直接可用，无需二次校验。
  - Step 3 编译器请直接消费 `CHART_TYPES` / `CHART_SPEC_LIMITS` 常量做类型切换与上限兜底，勿复制字面量。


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
