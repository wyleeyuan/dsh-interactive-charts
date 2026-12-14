# 架构说明

> 适用版本：`dsh-interactive-charts@0.1.0`，宿主 DeepSeek Harness `0.2.2-rc.5`。
> 本文描述的是**代码当前实际怎么做**。凡写「实测」的，都在 Node 里对着构建产物跑过；凡标「读代码」的，是从源码读出但未单独运行验证。
> 协作过程与各步的决策见 [DEV_LOG.md](./DEV_LOG.md)，分工与路线图见 [PROGRESS.md](./PROGRESS.md)。

## 一、它解决什么问题

模型不擅长画图，但擅长输出结构化的文字。这个插件让模型只写一小段声明式 JSON（「这是四个季度的营收」），由前端负责把它画成好看的、可交互的图。模型不需要了解 ECharts，也不能通过 JSON 注入样式或脚本。

有两条轨道：

| 轨道 | 围栏语言 | 用途 | 渲染方式 |
| --- | --- | --- | --- |
| 数据图表 | `chart`、`interactive-chart` | 可比较的数值、趋势、占比 | ECharts 6（Canvas） |
| 概念流程图 | `flow`、`interactive-flow` | 多步流程、架构、算法管线 | 自研分层排版 + 手写 SVG |

另外有一条不经过模型的入口：对话里任何数值型 Markdown 表格，旁边会出现「转为交互图表」按钮，由前端本地解析。

## 二、三层结构与数据流

```text
                 模型
                  │  输出 ```chart 或 ```flow 围栏
                  ▼
┌──────────────────────────────────────────────────────────────┐
│ 宿主（Node）                                                   │
│                                                              │
│  src/host/index.ts ── apply(ctx) ──► ctx.systemPrompt.section │  ← 启动时向系统提示词
│    │                                ({ name, order: 8000,     │    注册一份说明，告诉模型
│    └── src/host/prompt.ts             text, interpolate:false})│    什么时候出图、JSON 怎么写
│                                                              │
└──────────────────────────────────────────────────────────────┘
                  │ 围栏文本随普通 Markdown 下发到前端
                  ▼
┌──────────────────────────────────────────────────────────────┐
│ 浏览器 / Electron 渲染进程                                      │
│                                                              │
│  src/client/index.tsx ── apply(ctx)                           │
│    ├─ ctx.slots.register(… key: "chart" …, ChartFenceCard)    │  ← 占住宿主的围栏槽位
│    ├─ ctx.slots.register(… key: "flow"  …, FlowFenceCard)     │
│    ├─ configureChartTheme(ctx.theme, ctx.on("theme/change"))  │
│    └─ attachMarkdownTableEnhancer()                           │
│                                                              │
│  ChartFenceCard ──► parseChartSpec ──► compileChartSpec ──► echarts │
│  FlowFenceCard  ──► parseFlowSpec  ──► layoutFlowSpec  ──► <svg>   │
│                                                              │
└──────────────────────────────────────────────────────────────┘
                        ▲
                        │ 两个轨道共用，被三者使用：
┌───────────────────────┴──────────────────────────────────────┐
│ src/schema/（纯 TypeScript，无 DOM、无 Node 依赖）              │
│   validate.ts  table.ts  flow.ts  compile.ts  theme.ts        │
│   flowLayout.ts                                              │
│   index.ts 统一导出 22 个符号                                  │
└──────────────────────────────────────────────────────────────┘
```

### 关键设计决定：`schema` 是三方可共用的纯层

`src/schema/` 被**三个不同的运行时**导入：

- **宿主**（Node）只从里面取常量（图表类型、各上限、流程方向与节点种类）来拼提示词。打包后 `dist/host/index.js` 只有约 9 KB，不含 ECharts、不含 DOM 代码，布局与编译函数都被摇掉了（实测：纯 Node、无 `window` / `document` 可导入，零外部依赖）。
- **客户端**（浏览器）用它的解析、编译、排版。
- **测试**（Node）直接导入 `dist/schema/index.js`，不经过任何 React 或 DOM。

这是它能同时被这三方使用的原因：`schema` 里没有任何对环境的假设。`flowLayout.ts` 里的 `renderFlowToSvgString` 生成的是**字符串**，不是 DOM 元素，所以既能在浏览器里导出 SVG，也能在 Node 里断言渲染结果。

## 三、信任边界：模型输出是不可信输入

模型输出等同用户输入。整条链路上只有一道闸门：**清洗（sanitize）**。闸门之后的代码一律假定输入已经干净。

```text
围栏文本 ──JSON.parse──► unknown ──sanitize──► ChartSpec / FlowSpec ──► 编译 / 排版 / 渲染
                │                         │
             失败 → 退回源码            返回 null / 抛错 → 退回源码
```

`ChartFenceCard` 和 `FlowFenceCard` 是唯一调用清洗函数的地方（实测：客户端里所有用到 spec 的模块，导入的都是 `parse*` 之后的类型，没有任何一处把原始 JSON 对象直接送去渲染）。

### 清洗的两种结果

这个区分贯穿两个协议，是理解所有容错行为的关键：

| | 整体拒绝 | 字段级丢弃 / 截断 |
| --- | --- | --- |
| 含义 | 模型的意图无法确定 | 意图清楚，个别字段有问题 |
| 表现 | 代码块退回默认样式，显示原始源码 | 照常画出来，有问题的部分消失，**没有任何提示** |
| `chart` 的例子 | 不是对象、`type` 缺失或不在枚举内、`series` 缺失或清洗后为空 | `data` 里的 `null` / 字符串被删、`xAxis` 里的数字被删、未知字段被删、超上限截断 |
| `flow` 的例子 | 不是对象、`nodes` 缺失或为空、清洗后少于 2 个节点 | 缺 `label` 回退成 `id`、指向不存在节点的连线被删、超过 20 个节点截断 |

### `chart` 协议实测行为（`src/schema/validate.ts`）

上限：`maxSeries = 24`、`maxDataPoints = 2400`、`maxStringLength = 200`。超出**不报错**，截断到上限。

| 输入 | 结果 |
| --- | --- |
| `type` 是 `"Bar"`（大小写不对） | 整体拒绝（`stage: 'shape'`） |
| `data: [1, null, 3]` | 通过，得到 `[1, 3]`——**后面的点会错位到前一个类目下** |
| `data: ["1", 2]` | 通过，得到 `[2]`——带引号的数字被删 |
| `xAxis: ["a", 1, "b"]` | 通过，得到 `["a", "b"]`——标签整体左移 |
| `xAxis: [2021, 2022]`（年份是数字） | 通过，`xAxis` 整个消失，类目显示为 `#1`、`#2` |
| 30 个合法系列 | 截断到 24 个 |
| 30 个非法 + 5 个合法系列 | 通过，保留 5 个合法的（见第六节的修复） |
| `__proto__` 等键 | 被丢弃，`Object.prototype` 未被污染（实测） |

最后一列那几条「通过但错位」的行为，是提示词里那一节「违反就会画错的规则」的来源：它们**不是 bug**（清洗器按设计工作），但会画出与数据不符的图，所以必须在提示词里明确告诉模型别这么写。

### `flow` 协议实测行为（`src/schema/flow.ts`）

上限：`maxNodes = 20`、`maxEdges = 40`、`maxSteps = 16`、短文本 120 字符、详解 400 字符。

| 输入 | 结果 |
| --- | --- |
| 节点缺 `label` | 回退用 `id`，连线保留（Step 9 修复） |
| 节点缺 `id`、`id` 为空白或数字 | **节点被跳过，它的连线一起消失**——`id` 没有可回退的值 |
| `id` 重复 | 保留第一个 |
| 连线指向不存在的节点、自环 | 连线被删 |
| 完全没有连线 | 通过，所有节点在同一层（横向布局叠成一列） |
| 30 个节点 | 截断到 20 |
| `steps[].edges` 写成 `"a->b"`、`"a -> b"` 或 `{from, to}` | 都规范化成 `"a->b"`（Step 9 修复） |
| `steps[].edges` 写成 `"a->b->c"` | 整条丢弃（不是一条合法的边） |
| 不给 `steps` | 由 `buildFlowWalkthrough` 按节点顺序自动生成，所以每张图都支持「上一步 / 下一步」 |

上限的计数方式（实测）：**先清洗、合法的才占名额**。重复 `id` 和非对象节点不消耗 20 个的名额。

### 编译层不再二次校验

`compileChartSpec` 和 `layoutFlowSpec` 的输入假定已经清洗过。它们不做校验，也不对未清洗的输入做防御——把一个没有 `kind` 字段的原始节点直接传给 `renderFlowToSvgString` 会抛 `Cannot read properties of undefined (reading 'accent')`。这是内部约定，不是面向用户的边界。

## 四、宿主侧：提示词注入

`src/host/index.ts` 做的事只有一件：

```ts
ctx.systemPrompt.section({
  name: 'plugin:dsh-interactive-charts:guidance',
  order: 8000,
  text: CHART_GUIDANCE,
  interpolate: false,
});
```

四个字段各有不得不这么写的理由，都是踩过坑的：

- **`name` 带 `plugin:` 前缀**：宿主内置分段有 `tool:`、`ui:`、`plan:` 等前缀，撞名会让插件激活失败。
- **`order: 8000`**：宿主内置分段的顺序值里，5000 到 9000 之间是空的。取一个不与任何内置值相同的数，行为才可控。测试里逐一断言了它不等于 14 个已知的内置顺序值。
- **`interpolate: false`**：宿主对提示词做插值，只认连续的 `{{`，**且没有转义语法**。提示词里有 JSON，一旦出现 `{{` 每次模型请求都会失败。测试里双保险：既断言这个标志是 `false`，也断言文本里不含 `{{`。
- **没有 `default` 导出**：加载器取 `exports.default ?? exports`。一旦有 `default`，同模块的具名 `inject` 会被忽略，插件静默等待、永不激活。

提示词正文（`src/host/prompt.ts`）当前约 6000 字符，结构是：

1. **触发条件**。只在图表明显比表格或列表更清楚时出图；每个系列至少四个数据点；用户只要求「列出来」时照做。
2. **格式**。字段清单，常量从 `schema` 导入，不手写数字。
3. **违反就会画错的规则**。只写会导致解析失败或画出误导性结果的约束，不罗列样式细节。每一条在 `tests/step6-host.test.mjs` 里都对应一次真实渲染。
4. **图型选择建议**。
5. **一个完整示例**（两个轨道各一个）。示例本身在测试里走完整的解析 → 渲染。
6. `flow` 的对应内容。

第 1 条的门槛是 Step 8 实机回归补上的：最初只有「明显更清楚时才出图」，结果三个数的列表也画了柱状图。

## 五、客户端：渲染与降级

### 流式阶段

围栏的 props 里有 `streaming`。为 `true` 时卡片**完全不解析**内容，只显示骨架屏。原因很直接：流式期间 JSON 一定是不完整的，解析必然失败；如果此时降级，用户会先看到一闪而过的原始源码，再看到图。等 `streaming` 变成 `false` 才解析一次（`useMemo`，依赖 `code` 和 `streaming`）。

### 降级

解析失败时，卡片**返回 `children`**——也就是宿主默认的代码块组件。这叫「无损降级」：用户看到的和没装这个插件时完全一样，不会有空白或报错。返回 `null` 的话代码块就消失了。

`chart` 有一个额外的兜底：JSON 解析失败（`stage === 'json'`）时会再试一次 Markdown 表格解析（`parseMarkdownTableToChartSpec`），因为模型偶尔会把表格写进 `chart` 围栏。

### 主题

主题来源有三个，按优先级（`src/client/useChartTheme.ts`）：

1. 宿主的 `ctx.theme.getTheme().active.colorScheme`，变化通过 `ctx.on('theme/change')` 广播。
2. `<body data-ds-dark-theme>` 属性，用 `MutationObserver` 监听。
3. `prefers-color-scheme` 媒体查询。

卡片用 `useSyncExternalStore` 订阅，`ChartView` 在 `theme` 变化时整份重设 ECharts 配置（`setOption(option, { notMerge: true })`），所以**已经渲染出来的图会跟着主题切换**，不需要重新生成。

主题数据在 `src/schema/theme.ts` 和 `flowLayout.ts` 的 `getFlowVisualTokens`：深浅两套，各 8 色调色板。提示词里「系列保持 8 个以内」就是为了让每个系列有自己的颜色——而协议上限是 24 个，这是两个不同用途的数字。

### 尺寸

`ChartView` 用 `ResizeObserver` 监听容器，变化时调用 `chart.resize()`。`observe` 之后会立刻回调一次，所以首帧即使容器尺寸为 0，拿到尺寸后也会重绘。

## 六、构建与安装

### 三个构建产物

`scripts/build.mjs` 用 esbuild 产出三个文件：

| 产物 | 格式 | 平台 | 外部依赖 | 大小 |
| --- | --- | --- | --- | --- |
| `dist/host/index.js` | ESM | Node 22 | 无 | 约 9 KB |
| `dist/schema/index.js` | ESM | 中立 | 无 | 约 38 KB |
| `dist/client/client.js` | CJS，包在 `window.__ModuleLoader__.load({ id, factory })` 里 | 浏览器，压缩 | `react`、`react/jsx-runtime`（由宿主提供） | 约 625 KB |

客户端包大是因为 ECharts 被整个内联了进去——插件不能假设宿主已经加载了它。

### `dist/` 被提交进了仓库

这是为了让用户能在 Desktop 里直接填 GitHub 链接安装，不用先克隆再构建。代价是一条必须遵守的规则：

> **改了 `src/` 下任何文件，提交前必须 `npm run build`**，否则仓库里的 `dist/` 就是过时的，而用户装到的恰恰是 `dist/`。

`package.json` 里的 `"prepare": "npm run build"` 会在开发者克隆后 `npm install` 时自动重建。发布检查时实测（2026-12-14，npm 11.20.0）：

| 安装方式 | `prepare` 是否运行 | 结果 |
| --- | --- | --- |
| 当作依赖从 GitHub URL 安装（dsh `plugin add` 走的就是这条） | 否 | 成功，`dist/` 完整落地，不需要 `esbuild` |
| 克隆后 `npm install`（README 的开发者路径） | 是 | 成功，重新构建的产物与提交的**逐字节一致** |
| 克隆后 `npm install --omit=dev` | 是 | **失败**（找不到 `esbuild`），退出码 1；`dist/` 本身不受影响 |

第三行是已知限制：`prepare` 没有判断构建工具是否存在。它不在任何文档写的路径上。

### 安装的实际含义

`package.json` 有 `"private": true`，所以这个包**永远不会发到 npm registry**。「发布」在这里等于「`main` 分支可以通过 GitHub 链接安装」。`dsh plugin add` 只是把参数原样转给 pnpm，在 profile 目录里把它当普通依赖装。

## 七、测试策略

`npm test` 跑 `node --test tests/*.test.mjs`，**测的是构建产物**（`dist/`），不是源码。所以永远先 `npm run build` 再 `npm test`。当前 79 项。

| 手段 | 用在哪 | 做法 |
| --- | --- | --- |
| 真实 ECharts SSR 渲染 | 编译结果、提示词示例、主题颜色 | 用 `SVGRenderer` + `ssr: true` 在无 DOM 的环境里 `renderToSVGString()`，然后对 SVG 文本做断言 |
| 假 React 沙箱 | 卡片组件 | `vm.runInNewContext` 加一个手写的 `use_state` / `use_ref` / `use_effect`，直接调用组件函数得到元素树 |
| 字符串 SVG | 流程图布局与渲染 | `renderFlowToSvgString` 返回字符串，直接断言 |
| 假的宿主 `ctx` | 宿主入口、客户端入口 | 一个记录调用的对象，断言注册了什么 |

### 假 React 的边界（重要）

沙箱里的 `useSyncExternalStore` **只读快照、不订阅，也不会触发重渲染**。所以「事件 → 重渲染 → 画面变化」这一环在 Node 里测不到。Step 8 为了确认这一点做过变异检查：把宿主的 `ctx.on` 拿掉，「主题变成 dark」的断言照样通过，只有「注册了两个监听」那条会失败。

这类行为只能靠实机回归（[DEMO_PROMPTS.md](./DEMO_PROMPTS.md)）。测试的注释里写明了这个边界，读测试的人不要把它当成更强的保证。

### 回归测试的双重角色

`tests/step8-regression.test.mjs` 里有一部分断言的是**当前的实际行为**，包括不理想的行为（比如 `flow` 完全不给连线时能通过校验）。它们的作用是：行为一变，测试就失败，提醒人去同步更新提示词和文档。修掉这些行为时测试会红——**那时代码是对的，改测试**。

## 八、已知的局限与未修的问题

这些是发布检查（2026-12-14）确认存在、但本次没有处理的：

1. **`flow` 节点缺 `id` 时静默丢弃**，连带丢掉它的连线。`label` 的回退修复（Step 9）覆盖不到这里，因为 `id` 没有可回退的值。提示词要求每个节点都给 `id` 和 `label`，所以模型侧有引导，但代码侧仍是静默的。
2. **`flow` 超过 20 个节点静默截断**，没有任何提示。提示词要求模型精简到 20 个以内。
3. **`package.json` 声明了三个 `types` 入口**（`dist/*/index.d.ts`），但这些文件不存在——esbuild 不生成声明文件。运行不受影响（dsh 加载 `.js`），但用 TypeScript 导入 `./schema` 的人会找不到类型。`tsconfig.json` 里的 `declaration: true` 目前没有任何产物对应。
4. **`prepare` 在没有构建工具的环境下失败**（见上表第三行）。
5. **实机回归每条只跑过一次**。Step 8 的 19 条演示 Prompt 全部通过，但【模型】类条目（该不该出图）说明的是「这种问法下会这样」，不代表换一种问法也稳定。

## 九、改代码时的检查清单

- 改了 `src/schema/` 的清洗规则 → `tests/step8-regression.test.mjs` 里对应的断言、`src/host/prompt.ts` 里的说法、本文第三节的表格，三处要一起改。
- 改了 `src/host/prompt.ts` → 跑 `tests/step6-host.test.mjs`（里面有「每条警告都对应一次真实渲染」的测试），并重跑 `docs/DEMO_PROMPTS.md` 的第二、三节。
- 改了 `src/` 下任何文件 → 提交前 `npm run build`，确认 `dist/` 跟上了。
- 改了布局或排版 → `docs/DEMO_PROMPTS.md` 里标【协议】的条目要对着新代码重新实测，不能沿用旧结论。Step 8 有两条预期（E3、V2）就是凭印象写的，结果都写错了。
