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

## [Step 10] 架构说明、AI 协作审查记录与最终发布检查
- **日期**：2026-12-14
- **成员**：`whiplash2026@gmail.com`
- **提交**：`docs(step10): add architecture notes and AI review record, fix series-limit ordering`（本地提交，待推送）
- **如何完成（实现思路与关键决策）**：
  - **先拉取、再检查**。开始时远端已有成员 A 的 Step 9（`17f261f`、`c3afb06`），他把 `dist/` 纳入了 Git 跟踪以支持 GitHub 链接安装，并修掉了 Step 8 记录的三处 `flow` 问题里的两处。发布检查必须基于最新代码，所以先快进到 `c3afb06`。
  - **发布检查逐项实测，不采信提交信息里的结论**。成员 A 的记录写「78/78 通过」，我没有直接引用，而是在合并后的代码上重跑了类型检查和全量测试，并另外验证了下面这些当时没有任何人验证过的项：
    1. **`dist/` 与 `src/` 是否一致**。从提交的源码重新构建，三个产物与仓库里的**逐字节一致**。
    2. **`flow` 的两个修复是否真的成立**。缺 `label` 的四种情况（缺失、空串、纯空白、数字）都回退成 `id`，连线保留，能布局能渲染；分步连线对精确串、带空格、带制表符、对象、带多余键的对象都规范化成 `"a->b"`，重复的去掉，不存在的边仍被拒绝。
    3. **三种安装路径**（见下表）。
    4. **打包内容**。`npm pack --dry-run` 得到 8 个文件，该有的都在。`private: true` 意味着永远不发到 registry，「发布」等于「`main` 可以通过 GitHub 链接安装」。
    5. **README 对宿主契约的说法**。`order: 8000`、`interpolate: false`、四个图表类型、两组围栏别名，全部与构建产物一致。
  - **发现并修复一个缺陷**：`chart` 协议的系列数上限在清洗**之前**应用。`input.series.slice(0, 24)` 先截断再清洗，前 24 个里的非法系列会占掉名额，后面的合法系列被挡在外面；前 24 个全非法时整张图被拒绝，而模型其实给了可画的数据（实测：30 个非法 + 5 个合法 → `stage: 'shape'` 拒绝）。同文件里的数据点上限、以及 `flow` 的节点上限，顺序都是对的，只有这一处反了。这是我本人在 Step 2 写的代码；Step 8 的 19 条回归没有触发它（模型极少输出 24 个以上的系列）。修法是先清洗、合法的才计数，对任何正常输入的结果不变。新测试先对着旧构建跑确认失败，重建后通过。因为改了 `src/schema/`，`dist/schema/index.js` 与内联了它的 `dist/client/client.js` 一并重建（对压缩后的客户端包做了词级 diff，确认只有这一处变化）。
  - **新增 `docs/ARCHITECTURE.md`**：三层结构与数据流、信任边界（两种清洗结果的区分）、宿主侧四条契约各自的原因、构建与安装、测试策略及其边界、已知局限、改代码的检查清单。
  - **新增 `docs/AI_REVIEW.md`**：从 DEV_LOG 各步的「AI 建议检查与修正」小节归纳出六种反复出现的模式。两份文档里的数字都重新数过并与正文对上。
- **安装路径实测**（npm 11.20.0）：
  | 安装方式 | `prepare` 是否运行 | 结果 |
  | --- | --- | --- |
  | 当作依赖从 GitHub URL 安装（dsh `plugin add` 把参数原样转给 pnpm，走的就是这条） | 否 | 成功，`dist/` 完整落地，不需要 `esbuild` |
  | 克隆后 `npm install`（README 的开发者路径） | 是 | 成功，重新构建的产物与提交的逐字节一致 |
  | 克隆后 `npm install --omit=dev` | 是 | **失败**（找不到 `esbuild`），退出码 1；`dist/` 本身不受影响 |
  - 第三行是已知限制，不在任何文档写的路径上，本次未修。
  - 说明：dsh 转给的是 pnpm，本机 PATH 上没有 pnpm，所以「当作依赖安装」这一行是我用 npm 验证的；pnpm 下的结果来自成员 A 的 Step 9 实机安装。两种包管理器对依赖包的 `prepare` 策略相同（都不跑），但严格说这一行我没有用 pnpm 亲手跑过。
- **涉及文件**：
  - `docs/ARCHITECTURE.md`（新增）、`docs/AI_REVIEW.md`（新增）
  - `src/schema/validate.ts`（系列上限的计数顺序）
  - `tests/step2-schema.test.mjs`（新增 1 条）
  - `dist/schema/index.js`、`dist/client/client.js`（随源码重建）
  - `README.md`、`docs/PROGRESS.md`、`docs/DEV_LOG.md`
- **验证方式与结果**：
  - `npm run typecheck` → 通过（`tsc --noEmit` 退出 0）
  - `npm run build` → 通过
  - `npm test` → **79/79 通过**（原 78 条无回归 + 新增 1 条）
  - `git status` 在重建后为空 → 仓库里的 `dist/` 就是当前源码的构建产物
  - **本次修复没有改变任何已验证的行为**。把 `c3afb06` 的构建产物与修复后的逐项对比：提示词文本完全相同；26 项结果零差异（16 个图表输入，覆盖演示集涉及的全部形态以及 8 / 24 / 30 个系列、非法系列、表格兜底等边界；3 个流程输入各走解析 → 布局 → SVG）。唯一的行为差异就是被修的那个缺陷本身。所以 Step 8 的实机回归结论对当前的 `chart` 轨道仍然成立。
  - **发现但没有修的问题**（已写进 `docs/ARCHITECTURE.md` 第八节）：
    1. `flow` 节点缺 `id` 时静默丢弃，连带丢掉它的连线。Step 9 的 `label` 回退覆盖不到这里。
    2. `flow` 超过 20 个节点静默截断，没有任何提示。
    3. `package.json` 声明了三个 `types` 入口（`dist/*/index.d.ts`），但这些文件不存在——esbuild 不生成声明文件。运行不受影响。
    4. `prepare` 在没有构建工具的环境下失败（上表第三行）。
- **AI 建议检查与修正**（如使用 AI 辅助）：
  - **一次把构建日志当成 JSON**：`npm pack --dry-run --json` 的输出解析失败。原因是 `scripts/build.mjs` 用 `console.log` 输出，走的是 stdout，而 `npm pack` 会先触发 `prepare`，日志和 JSON 混进了同一个流。我第一次的修法是丢弃 stderr——没有用，因为日志根本不在 stderr。加 `--ignore-scripts` 跳过 `prepare` 才拿到干净的输出。与产品无关，但说明 `prepare` 的输出会污染任何想解析 `npm` 命令输出的工具。
  - **一次几乎把检查脚本的错误当成文档错误**：核对架构说明里的 28 条陈述时，有 1 条报「不符」——「提示词的上限常量是从 `schema` 导入的」。查下去发现 `prompt.ts` 把上限解构成了局部变量，用的是 `${maxSeries}`，而我的脚本匹配的是 `CHART_SPEC_LIMITS.maxSeries` 这个更长的字符串。文档是对的，脚本错了。这是模式 1 在「审查工具」上的重演，被审查的对象换成了一份讲这个模式的文档。
  - **一次以为 `prepare` 会删掉 `dist/`**：读 `build.mjs` 时看到第一行是 `rm -rf dist`，推断「没有 `esbuild` 时 `prepare` 会先删掉产物再失败」，也就是用户会丢失 `dist/`。实测后发现不是：`esbuild` 的 `import` 在模块加载阶段就失败了，根本没走到删除那一步。实际后果是「安装报错」而不是「产物丢失」，比我推断的轻。
  - **一次把 dsh 内部运行时的问题当成需要解决的事**：想用 dsh 自带的 pnpm 亲手跑一遍依赖安装，但 dsh 自带的 `node` 是个包装脚本，在应用沙箱之外跑不起来。这里本可以继续挖它的内部结构，但证据已经足够（npm 的结果 + 成员 A 的实机记录），就停了。**不是每个「我想亲自验证」的念头都值得追到底，判断标准是有没有已有的证据能替代。**
  - **记录自己的数字**：两份新文档里有「24 次」「28 条」这样的计数。写完之后用脚本重新数了一遍正文里列出的条目，与声称的数字全部对上。一份讲「标注要诚实」的文档，自己写的数字必须是对的。
- **交接提醒（给下一位）**：
  - **改了 `src/` 下任何文件，提交前必须 `npm run build`**（成员 A 在 Step 9 留下的提醒，这里再强调一次）。判断方法：`npm run build` 之后 `git status` 应该是空的。
  - **四个已知问题没有修**，都记在 `docs/ARCHITECTURE.md` 第八节。其中第 3 条（`types` 声明指向不存在的文件）修起来最简单：要么生成声明文件，要么把 `package.json` 里的 `types` 字段去掉。
  - **实机回归与当前代码的关系，要分两条轨道说**：
    - `chart` 轨道：Step 8 的 19 条回归之后只有本次这一处改动，而它对演示集涉及的输入零差异（见上）。结论仍然成立。
    - `flow` 轨道：**成员 A 在 Step 9 改了 `flow` 的清洗规则和提示词，那是在实机回归之后**。他的两处修复我在 Node 里逐条验证过，但模型读到新提示词之后的行为（F1–F3 会不会照常出流程图、E2 会不会按新加的「精简到 20 个节点」来做）**没有人实机验证过**。下次改动之前，建议先重跑演示集的第二节（F1–F3）和第四节（E2、E3）。
  - 路线图的 10 步到此全部完成。

## [Step 9] GitHub 零构建安装、Desktop 实机验证与演示产物归档
- **日期**：2026-12-14
- **成员**：`wyleeyuan@gmail.com`
- **提交**：`17f261f`（`flow` 清洗加固 + 预编译 `dist/` 支持 GitHub 链接安装）及本步文档与演示归档提交
- **如何完成（实现思路与关键决策）**：
  - **支持 GitHub 仓库链接免构建安装**：在 `package.json` 增加 `"prepare": "npm run build"`，并将 `.gitignore` 调整为跟踪预编译产物 `dist/host/index.js`、`dist/schema/index.js`、`dist/client/client.js`（继续忽略 `dist/**/*.map`），使 DeepSeek Harness Desktop 用户可直接填入 `https://github.com/wyleeyuan/dsh-interactive-charts` 一键安装而无需手动拉代码构建。
  - **承接 Step 8 边界加固（`17f261f`）**：修复 `src/schema/flow.ts` 中节点缺 `label` 导致链路断裂的问题（自动回退使用 `id`），并让 `steps[].edges` 同时兼容 `"a->b"`、带空格 `"a -> b"` 及 `{ from, to }` 对象写法；同步更新 `src/host/prompt.ts`、`tests/step8-regression.test.mjs` 与 `docs/DEMO_PROMPTS.md`。
  - **Desktop 实机安装与 4 项核心功能验证**：在 DeepSeek Harness Desktop `0.2.2-rc.5` 通过 GitHub 仓库 URL 完成安装，在同一会话内依次验证 4 条核心场景并通过插件内置工具栏一键导出矢量 SVG，归档至 `docs/assets/` 并嵌入 `README.md`：
    1. 双系列柱状图（C2）：`docs/assets/demo-bar-revenue.svg`（`720×400`）
    2. 交互概念流程图（F1，HTTP 缓存查找流程）：`docs/assets/demo-flow-http-cache.svg`（`2074×406`）
    3. 环形占比图（C3，市场份额占比）：`docs/assets/demo-pie-market-share.svg`（`720×400`）
    4. Markdown 表格一键转折线图（过去 6 个月接口 P95 响应时间）：`docs/assets/demo-table-to-chart-p95.svg`（`720×400`）
- **涉及文件**：
  - `docs/assets/demo-bar-revenue.svg`、`docs/assets/demo-flow-http-cache.svg`、`docs/assets/demo-pie-market-share.svg`、`docs/assets/demo-table-to-chart-p95.svg`（新增）
  - `README.md`、`docs/PROGRESS.md`、`docs/DEV_LOG.md`
  - （前置提交 `17f261f`）`package.json`、`.gitignore`、`dist/`、`src/schema/flow.ts`、`src/host/prompt.ts`、`tests/step8-regression.test.mjs`、`docs/DEMO_PROMPTS.md`
- **验证方式与结果**：
  - `npm run typecheck && npm run build && npm test` → **78/78 通过**（0 类型错误、0 构建告警）
  - DeepSeek Harness Desktop `0.2.2-rc.5` 实机通过 GitHub URL 安装运行，4 项核心场景（`chart` 柱/饼、`flow` 交互流程图、Markdown 表格一键转折线图）均正常渲染并成功导出 SVG。
- **交接提醒（给 `whiplash2026@gmail.com` 接手 Step 10）**：
  - `dist/` 现已纳入 Git 跟踪以支持 GitHub 仓库链接免构建安装；后续若修改 `src/` 下任意代码，请务必执行 `npm run build` 一并更新 `dist/` 后再提交。
  - Step 9 已全部收口，可直接基于最新 `main` 整理 Step 10（架构说明、AI 协作审查记录与最终发布检查）。

## [Step 8] 演示 Prompt 集与端到端回归（实机回归已完成：19 条全部通过，其中 N3 首轮失败、修复后复测通过）
- **日期**：2026-12-14
- **成员**：`whiplash2026@gmail.com`
- **提交**：`test: add step 8 regression suite, flow edge-case measurements and demo prompt set`、`fix(host): stop charting short lists and correct two regression expectations`、`docs: record second on-device regression round (N3 fix re-tested, 5 of 19 run)`、`docs: close step 8 after the full on-device regression`（均已推送至 `origin/main`）
- **如何完成（实现思路与关键决策）**：
  - **先实测 `flow` 的边界情况，再写测试**。成员 A 在 Step 7.5 给 `flow` 追加的提示词里没有「这样做会出问题」的说明，所以我读 `src/schema/flow.ts` 与 `src/schema/flowLayout.ts` 列出可疑情况，再用 `parseFlowSpec` → `layoutFlowSpec` → `renderFlowToSvgString` 逐项实测。这次读源码的推断**全部被实测证实**，与 Step 6 那次不同，但流程一样不能省。
  - 新增 `tests/step8-regression.test.mjs`（首轮 15 条，实机回归后补到 17 条），分四组：
    1. `chart` 非法内容降级（Step 4 留下的未验证项）：9 种被协议拒绝的内容都退回 `children`；合法但超限的内容被截断而不是降级。
    2. 两种围栏的流式态（Step 4 留下的未验证项）：流式期间不解析、不挂载图表，只显示骨架；坏 JSON 在流式期间同样显示骨架。
    3. `flow` 静默丢内容的实测行为（见下表）。
    4. 提示词里的两个示例各自能解析、布局、渲染；深浅主题下画出来的颜色等于各自主题的 token；实机回归后补了两条主题跟随的用例（见下文 V2）。
  - 新增 `docs/DEMO_PROMPTS.md`：19 条演示 Prompt，每条注明预期现象，并区分**【协议】**（代码决定，已实测）与**【模型】**（取决于模型，只能观察）。每条的预期输出格式都先在 Node 里验证过合法可渲染，避免给出一条演示 Prompt 却对应一个画不出来的结果。
- **`flow` 实测结果**（静默丢内容的部分最值得注意——校验通过、渲染成功、没有任何提示）：
  | 情况 | 实测行为 |
  | --- | --- |
  | 链条中间的节点缺 `label` | 该节点被丢，**它的连线也跟着没了**：`a→b→c` 退化成两个互不相连的节点 |
  | `id` 重复 | 保留第一个及其 `label` |
  | 连线指向不存在的节点 / 自环 | 连线被丢 |
  | 完全没有连线 | 通过校验，节点没有先后关系，全部放在**同一层**（横向布局下上下叠成一列） |
  | `steps[].edges` 写成对象数组，或带空格的 `"a -> b"` | 被静默丢弃，该步骤不高亮连线。只有精确的 `"a->b"` 保留 |
  | `steps[].nodes` 引用不存在的节点 | 无效引用被剔除；整步都无效时整步被丢 |
  | 超过 20 个节点 | 截断到 20，之后的节点与连线都没了 |
  | `kind` / `direction` 大小写不对；文本超长；不给 `steps`；不给 `direction` | 自动规范化或自动补全，不需要警告 |
  - **一个不是 bug 的发现**：直接把未经清洗的对象传给 `renderFlowToSvgString` 会抛 `Cannot read properties of undefined (reading 'accent')`，因为节点没有 `kind` 就查不到强调色。产品里所有调用点的输入都来自 `parseFlowSpec`（已补全 `kind`），所以不会触发。结论是这两个函数**依赖清洗先执行**，属于内部约定。
- **涉及文件**：
  - `tests/step8-regression.test.mjs`（实机回归后补了两条主题跟随的用例）
  - `docs/DEMO_PROMPTS.md`（实机回归后更正了 E3、V2 两条的预期）
  - `src/host/prompt.ts`（实机回归后收紧 `chart` 的触发条件；成员 A 写的 `flow` 一节未动）
  - `tests/step6-host.test.mjs`（提示词内容测试补三条断言）
  - `docs/PROGRESS.md`、`docs/DEV_LOG.md`
- **验证方式与结果**：
  - `npm run build` → 通过
  - `npm run typecheck` → 通过（`tsc --noEmit` 退出 0）
  - `npm test` → **78/78 通过**（原 61 条无回归 + Step 8 新增 17 条）
  - 演示 Prompt 集里 10 条「预期输出」全部在 Node 里验证为合法可渲染（5 张图表 + 5 张流程图）。
  - **实机回归第一轮**（Desktop `0.2.2-rc.5`，成员 B 手动执行，每条新开会话；跑了 N3 与 E3）：
    - **N3 失败**。问「把周一到周三的温度列一下：周一 21 度，周二 23 度，周三 22 度」，模型画了**柱状图**，预期是文字或小表格。这是「保守触发」的第一个反例：用户只要求「列一下」，只有三个数、没有趋势可看，模型仍然出图。
      - **原因**：原提示词只说「图表明显比表格或列表更清楚时才出图」，没有一个模型能判定的门槛，也没有排除「只要求列出」这种问法。三个数比大小，在模型看来仍算 "comparable numbers"。
      - **修复**：`chart` 一节加了两条规则。① 每个系列**至少四个数据点**，少于四个用一句话或小表格更快；② 用户只要求列出来、写出来、给出数字时照做，**列出不等于要图**，并把「最多三个值的短列表」列进不出图的范围。
      - 提示词内容测试同步加了这三条断言。修复在第二轮复测通过（见下）。
    - **E3 不是失败，是我把预期写错了**。演示集原写「三个节点会排在同一排」。实际是：三个节点没有先后关系，被放进同一层，横向布局下**上下叠成一列**，看起来像几个方块而不是流程。已在 Node 里核对 `layoutFlowSpec` 的输出（x 相同、y 各不相同），更正了演示集的描述，并给无连线用例补上「同层、同 x、不同 y」的断言。
    - **这次修复带来的新风险，下一轮要专门验证**：门槛定在「四个点」，会不会把 C1、C2（每个系列恰好四个点）和 E1（四个点含负值）也挡掉。第二轮已复测，没有误伤（见下）。
    - **E3 通过**：不出连线的三个节点确实被放在同一层、上下叠成一列，与（更正后的）预期一致。
    - **V2 不是实机跑出来的，是核对代码时发现我把预期写反了**。演示集原写「已渲染的图不会自动变色，需要重新渲染」。那是 Step 4 时的旧行为；成员 A 在 Step 7 接入了主题订阅（`ctx.on("theme/change")` + `useChartTheme`），现在已渲染的图会跟着切。已更正演示集，并补了两条回归用例：① 每个卡片渲染时恰好向宿主注册一个 `theme/change` 监听；② 没有 `theme` 服务的宿主按 `<body data-ds-dark-theme>` 判定主题。
      - **这两条用例的效力有限，要如实说**：假 React 不会因为订阅回调而重渲染，所以「广播 → 重渲染 → 图变色」这一环在 Node 里验证不了。做了一次变异检查确认：把宿主的 `ctx.on` 拿掉，「主题切换后读到 dark」的断言照样通过（因为假的 `useSyncExternalStore` 每次渲染都重读快照），只有「注册了两个监听」那条会失败。所以「已渲染的图真的会变色」仍然是【协议 + 读代码】，**要靠 V2 实机确认**。
  - **实机回归第二轮**（要求复测 N3，并跑恰好四个点的 C1、C2、E1；成员 B 反馈「测试通过」，本轮未附截图）：
    - N3、C1、C2、E1 **通过**。
    - 这说明两件事：N3 修好后不再出图；「至少四个点」的门槛没有把恰好四个点的数据挡掉。
  - **实机回归第三轮**（其余 14 条；成员 B 反馈「其他都测过了是对的」，未附截图）：
    - F1、F2、F3、N1、N2、N4、C3、C4、E2、V1、V2、V3、V4、V5 **全部通过**（成员 B 确认与预期一致）。
    - 其中最有分量的一条：**F1–F3 通过，说明模型在未被提及 `flow` 的情况下会自己输出流程图**。这是 Step 7.5 之后第一次在真实会话里确认 `flow` 能被触发，之前只验证过 `chart`。
    - **这份记录的局限，下一位要看清**：
      - 第三轮只有一句概括性的确认，**没有逐条的截图或观察描述**。所以这里能说的是「成员 B 确认与预期一致」，不能说每一项的细节都被记录下来了。
      - E2 里「模型是否主动精简到 20 步以内」、V1 里「骨架屏的实际观感」、V2 里「深色下的实际观感」这三点，演示集原本就标注为「尚未验证」。成员 B 确认通过，但没有描述具体看到了什么，**是否按理想情况表现没有独立记录**。
      - 每条只跑了一次（N3 跑了两次）。模型行为有随机性，**「稳定触发」仍然只建立在单次观察上**。
- **仍然存在的局限（不因为回归通过而消失）**：
  - 【模型】条目每条只验证过一次，换一种问法结果可能不同。
  - 演示集第六节的三条 `flow` 已知缺陷没有修，只是确认了「当前确实如此」；它们不是测试失败，但会影响用户实际看到的内容。
  - `flow` 提示词有三处值得补、本次没动（见下面的交接提醒）。
- **AI 建议检查与修正**（如使用 AI 辅助）：
  - **一条凭假设写的测试**：主题测试初稿断言「`flow` 含蓝色 `#2563EB`」，跑失败。原因是 `flow` 的节点强调色按 `kind` 取自调色板（起点绿、步骤蓝、判断黄、核心紫、结果红），而提示词里的示例没有 `process` 节点，图里根本不会出现蓝色。已改为从产品导出的 `getFlowVisualTokens` 取期望值，不再把种类与颜色的对应关系抄进测试。
  - **一处只靠读源码、没实测就写下的预期**：演示集 E3 的「排在同一排」和 V2 的「不会自动变色」都是凭印象写的，没有对着当前代码跑一遍。E3 是实机截图出来才发现描述不对；V2 是核对主题订阅代码时才发现结论反了（那是 Step 4 的旧行为，成员 A 在 Step 7 已经改掉）。两处都已更正，并各补了断言。教训与 Step 6 那次相同：**【协议】条目必须对当前代码实测后再写，不能沿用之前某一步的结论**。
  - **一次把探测脚本的错误当成产品 bug**：探测时 `renderFlowToSvgString` 抛错，一度以为是渲染函数的缺陷。追查调用点后确认是我绕过了清洗、直接传原始对象。产品代码无需修改。
  - **一个调研代理卡死**：计划模式里派出的只读调研代理在一条 `git status` 上挂了 20 多分钟没有进展。停掉后直接读源码，反而更快。
- **交接提醒（给下一位）**：
  - **以后改提示词、清洗器或布局时，按 `docs/DEMO_PROMPTS.md` 重跑实机回归**，每条新开会话，提问时不要提 `chart` 或 `flow`。第三节（不应当出图）和第二节（`flow`）最容易出问题，先跑这两节。
  - **`flow` 提示词有三处值得补，但本次没动**（那一节是成员 A 写的，是否修改由他决定）：
    1. 节点必须有 `label`，否则节点连同连线一起消失；
    2. `steps[].edges` 要用 `"a->b"` 字符串，不能用对象；
    3. 节点数上限 20，步骤多的流程要先精简。
    补进去之后，`tests/step8-regression.test.mjs` 里对应的断言要同步调整（那些断言现在记的是「当前确实会丢内容」）。
  - `tests/step8-regression.test.mjs` 第三节断言的是 `flow` **当前的缺陷行为**。成员 A 修掉其中任何一条（比如给缺 `label` 的节点补一个占位、或兼容对象形式的 `steps[].edges`），这些测试会失败——那时代码是对的，改测试即可。
  - 成员 A 可以直接拉取 `main` 开始 Step 9；演示截图和录屏可以直接用 `docs/DEMO_PROMPTS.md` 里的 Prompt。
## [Step 7.5] 声明式交互概念流程图（`flow` / `interactive-flow`）
- **日期**：2026-12-13
- **成员**：`wyleeyuan@gmail.com`
- **提交**：`feat(schema,client,host): add interactive concept flowchart (flow fence)`（已推送至 `origin/main`）
- **如何完成（实现思路与关键决策）**：
  - **协议与校验层（`src/schema/flow.ts`）**：定义 `FlowSpec`（`title`、`subtitle`、`direction: 'LR' | 'TB'`、`nodes`、`edges`、可选 `steps`），严格白名单清洗并过滤非法连线、重复节点与自环；提供 `buildFlowWalkthrough(spec)`，即便模型未显式给 `steps`，也会按节点顺序自动生成分步讲解序列。
  - **零依赖拓扑分层排版与离屏 SVG（`src/schema/flowLayout.ts`）**：实现基于 Kahn 拓扑排序与轻量重心法的分层排版引擎，自动识别环路回边（`isBackEdge`）并沿外侧虚线弧绕行；支持 `LR`（横向）与 `TB`（纵向）即时重排；内置 `renderFlowToSvgString` 直接生成独立矢量 SVG，复用于浏览器导出与 Node 无 DOM 单测。
  - **前端交互画布与卡片（`src/client/FlowView.tsx`、`src/client/FlowFenceCard.tsx`、`src/client/exportFlow.ts`、`src/client/index.tsx`）**：
    - 注册 `flow` 与 `interactive-flow` 两个围栏；流式阶段展示流程图骨架屏，解析失败无损降级回 `children`；
    - 支持**点击任意节点查看概念详解与流向**、点击**「逐步讲解」进入分步模式（上一步 / 下一步 / 总览，自动高亮当前步骤节点与连线并淡化其余部分）**、顶部工具栏支持**横向/纵向切换、源码视图、全屏弹窗复用与 PNG/SVG 导出**，深浅色自动跟随 `useChartTheme()`。
  - **宿主提示词引导（`src/host/prompt.ts`）**：在原有唯一系统提示词分段（`plugin:dsh-interactive-charts:guidance`、`interpolate: false`、零 `{{`）内追加 `Interactive concept flowcharts` 章节与合法单行 JSON 示例 `FLOW_EXAMPLE`，明确告知模型「比数值用 `chart`，讲流程/架构/原理用 `flow`」。
- **涉及文件**：
  - `src/schema/flow.ts`（新增）、`src/schema/flowLayout.ts`（新增）、`src/schema/index.ts`
  - `src/client/FlowView.tsx`（新增）、`src/client/FlowFenceCard.tsx`（新增）、`src/client/exportFlow.ts`（新增）、`src/client/index.tsx`
  - `src/host/prompt.ts`
  - `tests/step7_5-flow.test.mjs`（新增，5 条）、`tests/step1-poc.test.mjs`
  - `docs/PROGRESS.md`、`docs/DEV_LOG.md`
- **验证方式与结果**：
  - `npm run typecheck` → 通过（`tsc --noEmit` 退出 0）
  - `npm run build` → 通过（`dist/host/index.js`、`dist/schema/index.js`、`dist/client/client.js`）
  - `npm test` → **61/61 通过**（原有 56 条全绿无回归 + 新增 5 条覆盖 `FlowSpec` 清洗与环路回边、LR/TB 排版与双主题离屏 SVG、前端节点点击/分步讲解/方向切换/源码/全屏以及宿主 `flow` 示例端到端校验）
- **交接提醒（给 `whiplash2026@gmail.com` 接手 Step 8）**：
  - Step 8 端到端回归集建议同时覆盖 2–3 个概念讲解类 Prompt（如“画图讲解 Transformer 注意力机制 / HTTP 缓存流程”），验证模型在未提及 `flow` 时能否稳定触发交互流程图并支持点击节点与逐步讲解。

## [Step 7] Markdown 表格一键转交互图表与 Web / Desktop 明暗主题对齐
- **日期**：2026-12-13
- **成员**：`wyleeyuan@gmail.com`
- **提交**：`feat(client,schema): add Markdown table-to-chart converter and align Web/Desktop themes`（已推送至 `origin/main`）
- **如何完成（实现思路与关键决策）**：
  - **纯 Schema 层表格解析（`src/schema/table.ts`，由 `src/schema/index.ts` 统一导出）**：
    - 实现 `parseTableNumber`、`parseTableGridToChartSpec` 与 `parseMarkdownTableToChartSpec`，支持千分位逗号、货币符号（`¥`/`$`/`€`/`£`）与百分号数值解析，自动提取表头括号内的公共单位（如 `(M¥)`、`(%)`），自动过滤非数值备注列；对含缺失数值单元格（如 `—`）的整行跳过，避免沿用 Step 6 实测发现的“删点左移错位”问题。
    - 内置默认图型推断：单系列非负占比/求和约 100% 推断为 `pie`；4 个及以上时间类目标签（`Q1`、`2026`、`周一`、`Jan` 等）推断为 `line`；其余默认 `bar`。最终统一经过 `sanitizeChartSpec` 白名单清洗，保持全部协议上限与安全不变量。
  - **双入口 Markdown 表格转交互图表**：
    1. **普通对话 Markdown 表格一键转换（`src/client/tableEnhancer.ts`，由 `src/client/index.tsx` 挂载）**：基于语义 `<table>` + `MutationObserver`（不依赖脆弱的宿主特定 CSS 类名，自动跳过 `[data-dsh-interactive-charts]` 内部数据表与纯文本表），为页面中任意数值型 Markdown 表格顶部挂载「转为交互图表」按钮；点击即在表格上方展开交互图表卡片（支持 `柱状 / 折线 / 面积 / 饼图` 切换、PNG/SVG 导出、`ResizeObserver` 自适应与实时主题联动），再次点击完整销毁实例并清理监听。
    2. **围栏内 Markdown 表格兜底解析（`src/client/ChartFenceCard.tsx`）**：当 `chart` / `interactive-chart` 围栏 JSON 解析失败（`stage === 'json'`）时，自动尝试 `parseMarkdownTableToChartSpec(code)`，非表格非法文本仍无损回退 `children`。
  - **Web / Desktop 明暗主题细节对齐**：
    - 修复 `ChartFullscreenModal.tsx` 在深色模式下缺失 `--dsw-alias-bg-elevated` 时回退为 `#ffffff` 白底浅字不可读的问题，改为按 `theme` 显式区分 `#111827` / `#FFFFFF` 与文字/边框/阴影回退值。
    - 升级 `src/client/useChartTheme.ts`：补充 `document.documentElement[data-ds-dark-theme]`、`dataset.theme === 'dark'` 与 `window.matchMedia('(prefers-color-scheme: dark)')` 兜底，并新增 `subscribeChartTheme`（同时订阅宿主 `theme/change` 事件与 `document.body` 属性 `MutationObserver`），确保 Web 与 Desktop 切换主题时卡片、全屏弹窗和表格转换面板同步更新。
    - 对齐 `ChartFenceCard.tsx`、`ChartDataTable.tsx`（深浅色边框与斑马纹对比度）及 `styles.ts`（作用域内按钮 `:hover` / `:focus-visible` 交互态），继续保持围栏根元素无 `margin`。
- **涉及文件**：
  - `src/schema/table.ts`（新增）、`src/schema/index.ts`
  - `src/client/tableEnhancer.ts`（新增）、`src/client/index.tsx`、`src/client/ChartFenceCard.tsx`、`src/client/ChartDataTable.tsx`、`src/client/ChartFullscreenModal.tsx`、`src/client/useChartTheme.ts`、`src/client/styles.ts`
  - `tests/step7-table-and-theme.test.mjs`（新增，6 条）
  - `docs/PROGRESS.md`、`docs/DEV_LOG.md`
- **验证方式与结果**：
  - `npm run build` → 通过（`dist/host/index.js`、`dist/schema/index.js`、`dist/client/client.js`）
  - `npm run typecheck` → 通过（`tsc --noEmit` 退出 0）
  - `npm test` → **56/56 通过**（Step 1~6 原有 50 条全绿无回归 + Step 7 新增 6 条：数值解析、GFM 表格转折线并真实 ECharts SSR 渲染、占比饼图与转义管道符/缺失行保护、围栏内表格解析、深浅色弹窗与 `matchMedia` 回退、DOM `tableEnhancer` 自动增强与跳过内部/纯文本表）
- **AI 建议检查与修正**（如使用 AI 辅助）：
  - **发现并修复深色全屏弹窗白底隐患**：复查 `ChartFullscreenModal.tsx` 时发现其背景回退值硬编码 `#ffffff`，在未暴露 `--dsw-alias-bg-elevated` 的 Web 宿主深色模式下会出现白底白字；已按 `theme` 显式对齐深浅色表面与文字回退值并补充单测锁定。
  - **表格缺失值行对齐策略**：结合 Step 6 实测结论（`sanitizeChartSpec` 过滤 `null`/非数值会导致后续点左移错位），在 `parseTableGridToChartSpec` 中改为“整行所有数值列均有效才纳入”，保证类目与数值 100% 对齐。
- **交接提醒（给下一位 `whiplash2026@gmail.com` 接手 Step 8）**：
  - Step 8 端到端回归时可顺带在实机覆盖两项 Step 7 新能力：(1) 模型输出普通 Markdown 数值表格时，表格上方是否出现「转为交互图表」按钮并可展开/切图型/导出；(2) Web 与 Desktop 切换明暗主题时，卡片、数据表与全屏弹窗的对比度与背景是否同步跟随。

## [Step 6] 宿主插件：向系统提示词注入 `chart` 使用说明
- **日期**：2026-12-12
- **成员**：`whiplash2026@gmail.com`
- **提交**：`feat(host): inject chart fence guidance into the system prompt`
- **如何完成（实现思路与关键决策）**：
  - **注入机制选 `ctx.systemPrompt.section()`**。宿主的插件开发指南写明「Add prompt text with `ctx.systemPrompt.section()`」，内置插件普遍这么用。另外两条路都不如它直接：Skill 要模型先调用 `skill` 工具才看得到正文，多一跳；注册工具只能让模型调用函数，没法让它主动输出代码块。
  - 新增 `src/host/prompt.ts`：`buildChartGuidance()` 生成提示词正文，`CHART_GUIDANCE` 是构建期常量（约 3000 字符、约 760 token）。类型列表和三个上限数字直接从 `CHART_TYPES` / `CHART_SPEC_LIMITS` 拼出（承接 Step 5 交接要求），不手写。正文为英文，并要求图表文字跟随用户语言；触发条件保守——只在图表明显比表格更清楚时出图。
  - 修改 `src/host/index.ts`：导出 `inject = ['systemPrompt']`；`apply(ctx)` 注册一个分段，`order: 8000`，`interpolate: false`。分段名为 `plugin:dsh-interactive-charts:guidance`。
  - 提示词里「这样做会出问题」的条目**全部基于实测**，不是读源码的推断。先用真实 echarts（SSR 模式）跑了 26 项边界情况，再决定写什么。实测推翻了调研阶段的两条推断，所以这一步不能省：
    | 情况 | 实测结果 |
    | --- | --- |
    | `xAxis` 里是数字（如年份 `[2021, 2022]`） | 标签整体丢弃，显示 `#1`、`#2` |
    | `xAxis` 中间夹一个数字 | 该项被删，**后面的标签左移**，数据与标签错位 |
    | `data` 里夹 `null` | 该点被删，**后面的点左移** |
    | 饼图含负值 | 负值切片被静默删除，其余重新归一到 100%，图例里却还列着它 |
    | 饼图全零 | 画出**两个各占一半的完整扇形**，标签却是 `0%` |
    | 堆叠面积含负值 | 单个填充多边形跨越零线，形状有歧义 |
    | 长类目标签 | 被**抽稀**（6 个只画 2 个），不是重叠——多数类目没有标签 |
    | 9 个及以上系列 | 颜色开始重复（调色板 8 色） |
    | 量级悬殊的两条系列 | 小的一条贴着轴线，看起来是零 |
    | 类型大小写写错 / 不支持的类型 / `data` 里是字符串数字 | 整体解析失败，退回普通代码块 |
- **四个直接影响实现的宿主细节**（对照 `dsh 0.2.2-rc.5` 源码，经两轮独立调研核实）：
  1. **插值默认开启，且没有转义语法**。宿主只把连续的 `{{` 当作变量引用，遇到未注册的变量会抛错，而抛错发生在每次模型请求的提示词组装阶段——一个坏分段会让**所有**请求失败。所以必须设 `interpolate: false`；测试里再守一道，断言文本不含 `{{`。
  2. **加载器优先取默认导出**（`exports.default ?? exports`）。一旦模块有默认导出，同模块的具名 `inject` 会被忽略，插件将一直等待、`apply()` 永不执行。我们的产物只有具名导出，所以 `export const inject = [...]` 是正确的；测试断言产物没有 `default`。
  3. **`inject` 里的服务名拼错不会报任何错**，插件只是静默等待。这一点没法用测试防，只能靠实机验证。
  4. **分段排序**：内置顺序表在 5000（`TOOLS_SDK`）与 9000（`DELIVERABLE_FILE_REFERENCES`）之间为空，文档写明外部贡献可用任意有限值。取 8000 不会与内置分段相同（相同则按名字决胜）。
  - 另外确认：本机 Desktop 用的是 `standard` 预设。`minimal` 预设会把提示词替换成单一分段，本插件的提示词在那个预设下不生效。
- **涉及文件**：
  - `src/host/prompt.ts`（新增）、`src/host/index.ts`
  - `tests/step6-host.test.mjs`（新增，6 条）
  - `docs/PROGRESS.md`、`docs/DEV_LOG.md`
- **验证方式与结果**：
  - `npm run build` → 通过（`dist/host/index.js` 4.7 KB）
  - `npm run typecheck` → 通过（`tsc --noEmit` 退出 0）
  - `npm test` → **50/50 通过**（原 44 条无回归 + Step 6 新增 6 条）
  - 新增测试覆盖：导出形状（含「没有默认导出」）；注册了恰好一个分段且 `name` / `order` / `interpolate` 正确、`order` 不等于任何内置顺序值；`ctx` 缺失时的健壮性；提示词包含全部类型值与上限数字（与 `dist/schema` 的常量比对，不写死）；**给模型看的示例能通过 `parseChartSpec` 并真的渲染出图**；**提示词里每条警告都对应一次真实渲染的实测结果**（清洗器或编译器行为变了、提示词说法过时时，这条会失败）。
  - **实机端到端（`dsh 0.2.2-rc.5` Desktop，由成员 B 在真实会话中手动确认一次）**：重新构建并重启后新开会话，提问「过去四个季度营收分别是 12、18、22、29，帮我直观展示一下」，**没有提及 `chart`**。模型自己输出了 `chart` 围栏，前端渲染出柱状图；标题与类目标签是中文，跟随了提问语言；图表下方的文字只做总结，没有再附一张重复的表格。这同时说明 `inject` 的服务名正确、宿主插件已激活。
  - **仍未验证**：
    - **触发的稳定性**：目前只确认了一次「该出图时出图」。不该出图时是否不出图（例如只要数字、代码或一个小表格），以及数据不适合画图时是否按提示词改用表格，都没有测过。留给 Step 8 的端到端回归。
    - 提示词对 token 用量和缓存命中的实际影响。
    - 流式生成过程中图表的显示效果（留给 Step 8）。
- **AI 建议检查与修正**（如使用 AI 辅助）：
  - **读源码的推断有两处与实测不符**：调研阶段（计划模式下无法运行代码）推断「全零饼图各显示 50%」「长标签会全部重叠」，实测是「标签显示 0%、图形是两个半环」和「标签被抽稀」。提示词按实测结果写。
  - **一条规则写重了**：初稿写了「`xAxis` 的条目数必须与最长的 `data` 严格相等」。补测后发现标签偏少时只是自动补成 `#3` 这样的占位，不会错位；已改成准确的说法。
  - **探针脚本自己的 bug**：首次运行时全部报 `Assignment to constant variable`，是脚本里 `console.warn = oe = ...` 这句把 `const` 变量放进了赋值链，与产品代码无关。
- **交接提醒（给下一位 `wyleeyuan@gmail.com`）**：
  - **`~/.dsh/profiles/desktop` 里的插件目录是指向本仓库的符号链接**，在本仓库重新构建后，重启 DeepSeek Harness 就会加载到新的宿主代码。
  - 如果改了宿主代码后模型不出图：先看 Plugins 面板里 `dsh-interactive-charts` 的状态。显示 Running 但不出图，多半是提示词内容的问题；一直不变成 Running，则是 `inject` 的服务名有问题（那种情况不会报错）。
  - 提示词里改了任何「会出问题」的说法，`tests/step6-host.test.mjs` 里对应的实测断言要同步改。
  - 提示词目前不可配置。要做成可在设置里编辑，需要用 schemastery 或 zod 声明 `Config`，仓库现在两者都没有。

## [Step 5] 类 GPT 交互工具栏、数据表/全屏/导出与宿主主题订阅
- **日期**：2026-12-12
- **成员**：`wyleeyuan@gmail.com`
- **提交**：`feat(client): add interactive chart toolbar, data table, fullscreen modal, export and theme subscription`（已推送至 `origin/main`）
- **如何完成（实现思路与关键决策）**：
  - 升级 `src/client/ChartFenceCard.tsx`：在卡片头部实现完整的类 GPT 交互工具栏，支持四类图表（`柱状 / 折线 / 面积 / 饼图`）分段按钮本地零延迟切换（向 `ChartView` 传 `typeOverride`，不改动原始 `ChartSpec`；围栏 `code` 变更时自动重置 `typeOverride`）；支持 `数据表 / 源码 / 图表` 视图切换，点击任意图表类型按钮可自动从数据表或源码切回图表态；根元素继续不设 `margin`，保持 `dsh` 围栏层契约。
  - 新增 `src/client/ChartDataTable.tsx`：将 `ChartSpec` 渲染为可横向/纵向滚动的紧凑表格（`data-dsh-interactive-charts="data-table"`），展示类目列及右对齐等宽数字列，自动在表头拼接 `unit` 单位后缀，缺失值以 `—` 占位。
  - 新增 `src/client/ChartFullscreenModal.tsx`：独立全屏预览弹窗（`data-dsh-interactive-charts="fullscreen-modal"`、`role="dialog"`、`aria-modal="true"`），复用顶部交互工具栏，支持点击遮罩层、点击「退出全屏」按钮及 `Escape` 键关闭（卸载时清理 `keydown` 监听）。
  - 新增 `src/client/exportChart.ts`：
    - `exportChartAsPng`：借助 `ChartView` 新增的 `onChartReady` 回调获取当前 ECharts 实例，以 `pixelRatio: 2` 及当前深浅色背景色导出高清 PNG；
    - `exportChartAsSvg` / `renderChartToSvgString`：按需注册 `SVGRenderer`，通过 ECharts SSR 离屏渲染生成纯矢量 SVG 字符串（包含标题与当前 `typeOverride`），经 `Blob` + `URL.createObjectURL` 触发下载并在 `finally` 中释放 Object URL；
    - `sanitizeExportFilename`：清洗标题中的非法路径字符并限制长度，回退默认名 `chart`。
  - 接入宿主主题服务（承接 Step 4 交接提醒）：在 `src/client/index.tsx` 中将 `inject` 更新为 `['slots', 'theme'] as const`，并在 `apply(ctx)` 调用 `configureChartTheme(ctx.theme, subscribe)` 订阅 `theme/change` 事件；同步在 `package.json` 的 `dsh.client.inject` 追加 `@deepseek-ai/dsh-client-ui-theme`。
  - 更新 `src/client/ChartView.tsx`：新增可选 `onChartReady?: (chart: EChartsType | null) => void`（通过 `useRef` 保持引用稳定，不改变挂载 effect 依赖，完全保留 Step 4 的生命周期与就地降级逻辑）。
- **涉及文件**：
  - `src/client/ChartDataTable.tsx`（新增）、`src/client/ChartFullscreenModal.tsx`（新增）、`src/client/exportChart.ts`（新增）
  - `src/client/ChartFenceCard.tsx`、`src/client/ChartView.tsx`、`src/client/index.tsx`、`package.json`
  - `tests/step5-toolbar.test.mjs`（新增，5 组单测）、`tests/step1-poc.test.mjs`（更新 `inject` 断言）、`tests/helpers/client-bundle.mjs`（假 React 按组件隔离 hook 状态、`walk` 支持嵌套数组）
  - `docs/PROGRESS.md`、`docs/DEV_LOG.md`
- **验证方式与结果**：
  - `npm run build` → 通过（产出 `dist/host/index.js`、`dist/schema/index.js`、`dist/client/client.js`）
  - `npm run typecheck` → 通过（`tsc --noEmit` 退出 0）
  - `npm test` → **44/44 通过**（Step 1~4 原有 39 条全绿无回归 + Step 5 新增 5 条：图表类型切换与跨视图切回、数据表/源码视图切换、全屏弹窗打开/遮罩与 `Escape` 关闭及监听清理、真实离屏 SVG 与 2x PNG 导出及文件名清洗、宿主 `ctx.theme` 优先于 DOM 兜底及 `theme/change` 事件响应）
- **AI 建议检查与修正**（如使用 AI 辅助）：
  - **测试夹具 hook 状态串扰修复**：Step 5 给 `ChartFenceCard` 增加 `useState` 后，`tests/step4-chart-view.test.mjs` 中 `ChartView` 降级用例失败——根因是 `tests/helpers/client-bundle.mjs` 的 `createFakeReact()` 原先所有组件共享同一个扁平 `values[]` 数组，`ChartFenceCard` 的 `viewMode`（`'chart'`）污染了随后渲染的 `ChartView` 的 `error` state。已升级 `createFakeReact()` 按组件隔离 hook 存储，并让 `walk()` 支持递归遍历 JSX `.map()` 产生的嵌套数组。
  - **沙箱离屏 SVG 导出环境补全**：`vm.runInNewContext` 中 ECharts `SVGRenderer` 离屏初始化会调用 `document.createElement('canvas')` 测量文本以及 `setTimeout`/`clearTimeout`，在导出单测的假全局环境中补齐后即可运行真实的 ECharts 离屏 SVG 生成验证。
- **交接提醒（给下一位 `whiplash2026@gmail.com` 接手 Step 6）**：
  - 前端渲染、顶部交互工具栏、数据表、全屏预览、PNG/SVG 导出与宿主主题服务订阅均已就绪，且完全不触碰 `src/host/`。
  - Step 6 请在 `src/host/` 实现宿主插件（注入精简系统提示词或 Skill），直接复用 `src/schema/` 导出的 `CHART_TYPES` 与 `CHART_SPEC_LIMITS`，引导模型在需要数据可视化时稳定输出 ````chart` 代码块。

## [Step 4] 前端 ECharts 渲染组件
- **日期**：2026-12-11
- **成员**：`whiplash2026@gmail.com`
- **提交**：`feat(client): add ECharts ChartView with skeleton, theme tracking and in-place fallback`
- **如何完成（实现思路与关键决策）**：
  - 新增运行时依赖 `echarts@^6.1.0`，在 `ChartView` 内按需注册（`echarts/core` + `use([...])`），仅包含 `compileChartSpec` 产出的 Option 所需的 `BarChart` / `LineChart` / `PieChart`、`Grid` / `Tooltip` / `Legend` / `Title` 组件、`LegacyGridContainLabel` 与 `CanvasRenderer`。
  - 新增 `src/client/ChartView.tsx`：`useRef` 容器 → `echarts.init(dom, undefined, { renderer: 'canvas' })` → `setOption(compileChartSpec(spec, { theme, typeOverride }), { notMerge: true })`；`ResizeObserver` 监听容器尺寸并 `resize()`（尺寸为 0 时跳过）；卸载时 `dispose()`。`init` / `setOption` / `resize` 任一抛错都**就地**降级为占位（隐藏画布、显示错误文案），不向上冒泡。
  - 新增 `src/client/useChartTheme.ts`：`resolveChartTheme()` 按优先级解析主题——宿主主题服务 `ctx.theme.getTheme().active.colorScheme` → `<body data-ds-dark-theme>` 标记 → `'light'`；`useChartTheme()` 基于 `useSyncExternalStore` 订阅变化。**入口尚未调用 `configureChartTheme`**，因此当前实际生效的是 DOM 兜底分支，跟随主题切换的订阅还没接上。
  - 新增 `src/client/styles.ts`：骨架屏动画需要 `@keyframes`，无法用内联 style 表达，故幂等注入一段极小的 `<style>`（含 `prefers-reduced-motion` 时关闭动画）。
  - 升级 `src/client/ChartFenceCard.tsx`：临时解析桩 `tryParsePreviewSpec` 换成 `parseChartSpec`；流式态由文字占位改为骨架屏（使用 `--dsw-alias-*` token 跟随宿主主题）；就绪态渲染标题 / 副标题 + `ChartView`（高 320px），保留「查看源码 / 查看图表」切换。**三态契约未变**：`streaming` / `ready` 标记、解析失败返回 `children`。
  - 按宿主契约修正：围栏层的根元素**不设外边距**（宿主的围栏块盒已负责它与相邻块的间距，层再加 margin 会双重间距）。来源：`dsh-client-ui-chat` README 的 fence layer 约定。
  - 修复 `package.json` 缺失的 `dsh.bundle.patch` 声明（见下「安装验证」）。顺带把 `dependencies` 移到 `devDependencies` 之前。
  - 构建脚本：client 入口开启 `minify`（内联 echarts 后体积 1.45 MB → 562 KB，gzip 193 KB）；修正 Step 3 留下的重复注释编号。
  - **挂载入口 `src/client/index.tsx` 未改动**：成员 A 在 Step 1 定的契约在 `rc.5` 上是正确的（见下）。
- **挂载契约核对（`dsh 0.2.2-rc.5`，读 `app.asar` 内源码与 README）**：
  - `conversation.chat.markdown.fence` 存在，由 `dsh-client-ui-chat` 的 `conversation.view` 条目声明，种类为 `hoc`、作用域为 `session`。
  - `ChatView` 对每个带语言的围栏调用 `renderSlot('conversation.chat.markdown.fence', fence, { entryKey: fence.lang, children: <FenceCodeBlock … diff={false} /> })`；owner props 带 `lang` / `code` / `streaming` / `meta`（info string 的剩余部分）。
  - README 原文要点：`entryKey` 是**小写**的围栏语言；不渲染 `children` 的层替换代码块，渲染 `children` 的层是对它的装饰；层需自行捕获与内容相关的错误；**无法渲染未完成内容的层应在 `streaming` 为 true 时渲染 `children`**；层的根元素不设外边距。
  - 宿主内置层用同样的描述符形状 `{ name, key, id }`（例如 math 层的 `id` 是 `@deepseek-ai/dsh-client-ui-chat/fence/math`），与本插件一致。
  - 与实现的差异（有意保留）：流式期间本插件显示骨架屏而非 `children`。骨架屏不解析内容、不会崩溃，不违反「层自行捕获错误」的要求，且这是路线图与 Step 1 PoC 的既定设计；但它偏离 README 的推荐做法，改回「流式时显示源码」只需动 `ChartFenceCard` 的一个分支。
- **安装与实机验证（隔离 `DSH_HOME`，未触碰真实 `~/.dsh`）**：
  - **发现并修复：`package.json` 缺少 `dsh.bundle`**。未经此声明时 `dsh plugin --profile web add <目录>` 会警告 `declares no dsh.bundle — installed as a plain dependency, not a profile layer`，插件的 `cordis.patch.yml` 不会被应用，`--dump-config` 里也没有 `interactive-charts` 行。加上 `"dsh": { "bundle": { "patch": "./cordis.patch.yml" } }` 后，安装器把包名追加进 `dsh.profile.bundles`，配置树中出现 `# == dsh-interactive-charts` / `- id: interactive-charts` / `name: dsh-interactive-charts`。
  - `dsh --version` → `0.2.2-rc.5`。
  - `dsh web --no-open --port 0` 启动正常，服务端日志无插件报错。
  - 浏览器打开后：宿主 boot 清单含 `id: dsh-interactive-charts`，其 `client.js` 已被请求（HTTP 200，575980 字节，即本次构建产物）；宿主当时处于深色模式（`<body data-ds-dark-theme>`、`color-scheme: dark`）。
  - 宿主「Plugins → Installed plugins → dsh-interactive-charts」显示 **Components: 1 total · 1 running**，行 `interactive-charts` 状态 **Running**。
- **涉及文件**：
  - `src/client/ChartView.tsx`（新增）、`src/client/useChartTheme.ts`（新增）、`src/client/styles.ts`（新增）
  - `src/client/ChartFenceCard.tsx`
  - `scripts/build.mjs`、`package.json`、`package-lock.json`
  - `tests/step4-chart-view.test.mjs`（新增）、`tests/step4-render.test.mjs`（新增）、`tests/helpers/client-bundle.mjs`（新增）
  - `tests/step1-poc.test.mjs`（改用共享 helper，**断言未变**）
  - `docs/PROGRESS.md`、`docs/DEV_LOG.md`
- **验证方式与结果**：
  - `npm run build` → 通过（`dist/host/index.js`、`dist/schema/index.js`、`dist/client/client.js`）
  - `npm run typecheck` → 通过（`tsc --noEmit` 退出 0）
  - `npm test` → **39/39 通过**（原 24 条无回归 + Step 4 新增 15 条）
  - 组件层（`tests/step4-chart-view.test.mjs`，在 `vm` 沙箱中加载真实 `dist/client/client.js`）：流式骨架屏、就绪态标题与清洗后的 spec、无标题时不渲染空标题行、非法 spec 回退 `children`、**`init` 抛错时就地降级**（用真实内联的 echarts + 无 `getContext` 的容器触发）、容器始终无尺寸时安全跳过、深色 / 浅色主题解析。
  - 真实渲染层（`tests/step4-render.test.mjs`，echarts SSR 模式，无需 DOM）：6 种图表配置 × 2 种主题全部出图且**无 ECharts 告警**；围栏源码 → `parseChartSpec` → `compileChartSpec` → echarts 的端到端链路；`typeOverride` 切换；主题 token 的颜色确实被绘制；`includeTitle` 行为。
  - **实机端到端（`dsh 0.2.2-rc.5` Desktop，由成员 B 在真实会话中手动确认）**：通过 Plugins 面板的 Add plugin 安装本地目录并重启后，在会话里让模型输出 `chart` 围栏，**图表卡片渲染出图**。这一项同时说明客户端 `apply()` 注册 fence 层成功（此前只在隔离环境里看到 Host 侧 Running）。
  - **仍未在实机上逐项确认**（留给 Step 8 的端到端回归）：
    - 流式阶段的骨架屏、非法 `chart` 内容回退为普通代码块、`ResizeObserver` 的实际自适应。这三项只有自动化测试覆盖。
    - 深色主题下的实际配色，以及切换主题后图表是否跟随——入口尚未接入主题服务，**已渲染的图表不会随主题切换自动更新**，需重新渲染才会更新。
    - 以上确认只覆盖 Desktop；`dsh --profile web` 只验证到插件安装与运行。
- **AI 建议检查与修正**（如使用 AI 辅助）：
  - **一次因环境版本导致的误判，已更正**：本步开始时本机安装的是 `0.2.2-rc.1`。在那个构建里 `conversation.chat.markdown.fence` 确实不存在（`grep -a -c` 为 0；应用自带的 109 个槽位目录里没有它；Markdown 的 `code` 节点硬编码渲染，只特判 `math`），据此一度判断现有挂载点无效、需要整体替换 `assistant-step`。用户升级到 `rc.5` 后复核，该槽位存在且契约与成员 A 的 Step 1 记录一致。**结论：Step 1 的挂载契约是对的；误判的原因是把旧版本的行为当成了当前版本。**
  - **`dsh.bundle` 缺失是真实存在的问题**，与版本无关：没有它插件不会被当作 profile 层。Step 1 记录的 `--dump-config` 验证显示当时配置树里有 `interactive-charts` 行，但本次通过 `dsh plugin add` 安装时它并不出现——两者为何不同我没有查证（可能当时带了 `--patch` 或手工加过 bundles），建议成员 A 确认一下自己当时的安装方式。
  - **echarts 6.x 的导入路径与 5.x 不同**：按需引入的图表 / 组件已拆到 `echarts/charts`、`echarts/components`、`echarts/renderers` / `echarts/features`，`echarts/core` 只提供 `init` / `use` 等。5.x 时代的 `import { BarChart } from 'echarts/core'` 在 6.x 下得到 `undefined`。Step 3 交接提醒里的 `setOption(option, true)` 在 6.x 的类型下也不成立，第二个参数是 `SetOptionOpts` 对象，已改为 `{ notMerge: true }`。
  - **`grid.containLabel` 弃用告警**：首次真实渲染时 echarts 打印 `Specified grid.containLabel but no use(LegacyGridContainLabel)`。已在 `ChartView` 注册 `LegacyGridContainLabel` 消除告警，不改变 `compile.ts` 的产出。是否改用 v6 推荐的 `grid.outerBoundsMode` 留给 `compile.ts` 的负责人决定——那会改变坐标轴布局。
  - **测试夹具需要 `navigator`**：内联的 zrender 在模块作用域做环境探测，沙箱里有 `window` 却没有 `navigator` 时会抛 `ReferenceError`。给夹具补上 `navigator`（真实浏览器里天然存在）即可，不是产品代码问题。
  - **测试断言的两次自我修正**：(1) echarts SSR 输出里带有随实例递增的 CSS 类名（`zr0-cls-0`、`zr1-cls-2`），直接比较字符串会误判“不确定”，归一化后才验证了渲染确定性；(2) 一度写了“主题服务优先于 DOM”的测试，但该分支从 bundle 外部无法注入，属于空断言，已删除并在“仍未验证”中如实列出。
  - **一次偏离计划后的回退**：中途为了可测性引入了 `echartsRuntime.ts` 间接层，并打算为此改动 `index.tsx`；发现超出计划范围且并非必要后已删除。
- **交接提醒（给下一位 `wyleeyuan@gmail.com`）**：
  - Step 6 之前模型不会主动输出 `chart` 围栏。要手动触发，在会话里贴一个现成的 `chart` 代码块让模型原样复述即可，例如 `{"type":"bar","title":"季度营收","xAxis":["Q1","Q2"],"series":[{"name":"营收","data":[12,18]}]}`。
  - Step 5 的交互工具栏可以直接基于现有结构扩展：`ChartFenceCard` 已有「查看源码 / 查看图表」切换；本地切换图表类型只需给 `ChartView` 传 `typeOverride`，它会以 `notMerge` 重编译，无需改动原始 `ChartSpec`。
  - 接入主题服务：在入口 `apply(ctx)` 里调用 `configureChartTheme(ctx.theme, (listener) => ctx.on("theme/change", listener))`，并把 `'theme'` 加进导出的 `inject` 数组、把 `@deepseek-ai/dsh-client-ui-theme` 加进 `package.json` 的 `dsh.client.inject`。这一步会改动 `index.tsx` 与 Step 1 测试里 `inject` 的断言（`['slots']`），适合和 Step 5 一起做。
  - `ChartView` 的注册清单集中在文件顶部，新增系列类型（如散点图）时在那里补登记，并同步 `tests/step4-render.test.mjs` 顶部的清单（测试与产品用同一份扩展，改了一处要改另一处）。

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
