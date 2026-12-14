/**
 * Step 8 端到端回归(可在 Node 里自动化验证的部分)。
 *
 * 覆盖三类:
 * 1. 之前各步留下、能在 Node 里验证的项:`chart` 非法内容降级、两种围栏的流式态、深浅主题渲染;
 * 2. `flow` 协议「静默丢内容」的实测行为——行为变了这里会失败,提示词里的说法才不会过时;
 * 3. 提示词里给模型看的两个示例各自真的能解析、布局、渲染。
 *
 * 需要真实会话才能验证的项(模型是否自己出图、流式显示的实际观感)记录在 docs/DEMO_PROMPTS.md。
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import * as echarts from 'echarts/core';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TitleComponent, TooltipComponent } from 'echarts/components';
import { LegacyGridContainLabel } from 'echarts/features';
import { SVGRenderer } from 'echarts/renderers';
import { loadClientBundle, findByMarker, findElement, walk, SLOT_NAME } from './helpers/client-bundle.mjs';

const rootDir = resolve(import.meta.dirname, '..');
const schema = await import(resolve(rootDir, 'dist/schema/index.js'));
const host = await import(resolve(rootDir, 'dist/host/index.js'));
const { parseChartSpec, compileChartSpec, parseFlowSpec, layoutFlowSpec, renderFlowToSvgString, buildFlowWalkthrough, getChartThemeTokens, getFlowVisualTokens } = schema;

// 与 src/client/ChartView.tsx 相同的注册清单,仅把 CanvasRenderer 换成 SVGRenderer 以便无 DOM 渲染。
echarts.use([
  BarChart,
  LineChart,
  PieChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
  LegacyGridContainLabel,
  SVGRenderer,
]);

const node = (id, label, kind = 'process') => ({ id, label, kind });
const edge = (from, to) => ({ from, to });

// ---------- chart 渲染 ----------

function renderChart(spec, options = {}) {
  const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 600, height: 320 });
  try {
    chart.setOption(compileChartSpec(spec, options), { notMerge: true });
    return chart.renderToSVGString();
  } finally {
    chart.dispose();
  }
}

const paintedColors = (svg) =>
  new Set((svg.match(/#[0-9a-fA-F]{6}\b/g) ?? []).map((color) => color.toUpperCase()));

// ---------- 组件层 ----------

/** 取出指定围栏语言的卡片组件。 */
async function loadFenceCards() {
  const bundle = await loadClientBundle();
  const registrations = bundle.applyWithFakeSlots();
  const card = (key) => {
    const match = registrations.find((r) => r.descriptor.key === key);
    assert.ok(match, `fence "${key}" should be registered`);
    return match.component;
  };
  return { ...bundle, ChartFenceCard: card('chart'), FlowFenceCard: card('flow') };
}

const VALID_CHART = JSON.stringify({
  type: 'bar',
  title: 'Revenue',
  xAxis: ['Q1', 'Q2'],
  series: [{ name: 'Cloud', data: [12, 18] }],
});
const VALID_FLOW = JSON.stringify({
  title: 'Pipeline',
  nodes: [node('a', 'Ingest', 'start'), node('b', 'Index', 'end')],
  edges: [edge('a', 'b')],
});

// =====================================================================
// 1. chart:非法内容降级(Step 4 留下的未验证项)
// =====================================================================

test('chart card falls back to the default code block for content the protocol rejects', async () => {
  const { ChartFenceCard } = await loadFenceCards();

  const rejected = [
    ['malformed JSON', '{not valid json'],
    ['empty block', ''],
    ['not an object', '[1, 2, 3]'],
    ['unsupported type', JSON.stringify({ type: 'scatter', series: [{ name: 'A', data: [1] }] })],
    ['wrong-cased type', JSON.stringify({ type: 'Bar', series: [{ name: 'A', data: [1] }] })],
    ['missing series', JSON.stringify({ type: 'bar' })],
    ['empty series', JSON.stringify({ type: 'bar', series: [] })],
    ['series without a name', JSON.stringify({ type: 'bar', series: [{ data: [1] }] })],
    ['series with no numeric data', JSON.stringify({ type: 'bar', series: [{ name: 'A', data: ['x', null] }] })],
  ];
  for (const [label, code] of rejected) {
    const result = ChartFenceCard({ lang: 'chart', code, streaming: false, children: 'FALLBACK' });
    assert.equal(result, 'FALLBACK', `${label} must fall back`);
  }

  // 没有 children 时返回 null,不抛错。
  assert.equal(ChartFenceCard({ lang: 'chart', code: 'nope', streaming: false, children: undefined }), null);
});

test('chart card still renders when content is legal but oversized (limits truncate, they do not reject)', async () => {
  const { ChartFenceCard } = await loadFenceCards();

  // 超过上限的内容会被截断,而不是降级:这属于容错,不该把一张能画的图退回成源码。
  const oversized = JSON.stringify({
    type: 'bar',
    title: 'x'.repeat(500),
    series: Array.from({ length: 40 }, (_, i) => ({ name: 'S' + i, data: [i] })),
  });
  const tree = ChartFenceCard({ lang: 'chart', code: oversized, streaming: false, children: 'FALLBACK' });
  assert.equal(tree.props['data-dsh-interactive-charts'], 'ready');
});

// =====================================================================
// 2. 两种围栏的流式态(Step 4 留下的未验证项)
// =====================================================================

test('both cards show a skeleton while streaming and never parse the code', async () => {
  const { ChartFenceCard, FlowFenceCard } = await loadFenceCards();

  // 故意给完整合法的内容:流式期间即使 code 已完整也不该渲染图表。
  for (const [Card, code, attr] of [
    [ChartFenceCard, VALID_CHART, 'data-dsh-interactive-charts'],
    [FlowFenceCard, VALID_FLOW, 'data-dsh-interactive-flow'],
  ]) {
    const tree = Card({ lang: 'x', code, streaming: true, children: 'FALLBACK' });
    assert.equal(tree.props[attr], 'streaming');

    const markers = [];
    walk(tree, (n) => {
      const value = n.props?.[attr];
      if (value !== undefined) markers.push(value);
      // 骨架是尚未执行的函数元素,调用它才能看到内部;内部不应有图表/流程图的宿主元素。
      if (typeof n.type === 'function' && !n.props?.spec) {
        walk(n.type(n.props), (inner) => {
          const v = inner.props?.[attr];
          if (v !== undefined) markers.push(v);
        });
      }
    });
    assert.deepEqual(markers, ['streaming'], 'only the streaming marker should appear');
  }

  // 流式态不依赖 code 是否可解析:坏 JSON 也显示骨架,而不是降级。
  const bad = ChartFenceCard({ lang: 'chart', code: '{broken', streaming: true, children: 'FALLBACK' });
  assert.equal(bad.props['data-dsh-interactive-charts'], 'streaming');
});

test('a streaming block switches to the real card once the stream closes', async () => {
  const { ChartFenceCard } = await loadFenceCards();
  const streaming = ChartFenceCard({ lang: 'chart', code: VALID_CHART, streaming: true, children: 'FALLBACK' });
  const ready = ChartFenceCard({ lang: 'chart', code: VALID_CHART, streaming: false, children: 'FALLBACK' });
  assert.equal(streaming.props['data-dsh-interactive-charts'], 'streaming');
  assert.equal(ready.props['data-dsh-interactive-charts'], 'ready');
});

// =====================================================================
// 3. flow:静默丢内容的实测行为
//    每一条都对应 docs/DEV_LOG.md [Step 8] 里的实测记录。
// =====================================================================

const parseFlow = (obj) => parseFlowSpec(JSON.stringify(obj));
const edgeList = (spec) => spec.edges.map((e) => `${e.from}->${e.to}`);

test('flow: a node without a label is dropped together with every edge touching it', () => {
  const { spec } = parseFlow({
    nodes: [node('a', 'Start', 'start'), { id: 'b', kind: 'process' }, node('c', 'End', 'end')],
    edges: [edge('a', 'b'), edge('b', 'c')],
  });
  // 一条 a→b→c 的链退化成两个互不相连的节点,而校验是通过的。
  assert.deepEqual(spec.nodes.map((n) => n.id), ['a', 'c']);
  assert.deepEqual(edgeList(spec), []);
});

test('flow: a duplicate id keeps the first node and its label', () => {
  const { spec } = parseFlow({
    nodes: [node('a', 'First'), node('a', 'Second'), node('b', 'End')],
    edges: [edge('a', 'b')],
  });
  assert.equal(spec.nodes.length, 2);
  assert.equal(spec.nodes[0].label, 'First');
  assert.deepEqual(edgeList(spec), ['a->b']);
});

test('flow: edges that reference an unknown node or loop to themselves are dropped', () => {
  const { spec } = parseFlow({
    nodes: [node('a', 'A'), node('b', 'B'), node('c', 'C')],
    edges: [edge('a', 'b'), edge('a', 'ghost'), edge('b', 'b'), edge('b', 'c')],
  });
  assert.deepEqual(edgeList(spec), ['a->b', 'b->c']);
});

test('flow: a spec with no edges is accepted and puts every node in the same layer', () => {
  const { ok, spec } = parseFlow({ nodes: [node('a', 'A'), node('b', 'B'), node('c', 'C'), node('d', 'D')] });
  assert.equal(ok, true);
  assert.deepEqual(spec.edges, []);
  const layout = layoutFlowSpec(spec);
  // 没有连线就没有先后关系,所有节点落在同一层:横向布局(及不给 direction 时的自动选择)下上下叠放成一列,
  // 纵向布局下左右排成一行。这里只断言默认的横向;两种方向在实机截图和 Node 里都核对过。
  assert.equal(layout.direction, 'LR');
  assert.equal(new Set(layout.nodes.map((n) => n.layer)).size, 1, 'no edges means no ordering');
  assert.equal(new Set(layout.nodes.map((n) => n.x)).size, 1, 'same layer in LR means the same column');
  assert.equal(new Set(layout.nodes.map((n) => n.y)).size, layout.nodes.length, 'and one row each');

  // 纵向布局:同一层变成同一行。
  const vertical = layoutFlowSpec({ ...spec, direction: 'TB' });
  assert.equal(new Set(vertical.nodes.map((n) => n.layer)).size, 1);
  assert.equal(new Set(vertical.nodes.map((n) => n.y)).size, 1, 'same layer in TB means the same row');
  assert.equal(new Set(vertical.nodes.map((n) => n.x)).size, vertical.nodes.length, 'and one column each');
});

test('flow: step edges are kept only in the exact "from->to" form', () => {
  const base = { nodes: [node('a', 'A'), node('b', 'B')], edges: [edge('a', 'b')] };

  // 对象数组是最自然的写法,但它会被静默丢掉。
  const asObjects = parseFlow({ ...base, steps: [{ title: 't', description: 'd', nodes: ['a'], edges: [{ from: 'a', to: 'b' }] }] });
  assert.equal(asObjects.spec.steps[0].edges, undefined);

  // 带空格的字符串同样被丢掉。
  const withSpaces = parseFlow({ ...base, steps: [{ title: 't', description: 'd', nodes: ['a'], edges: ['a -> b'] }] });
  assert.equal(withSpaces.spec.steps[0].edges, undefined);

  // 只有精确的 "a->b" 保留。
  const exact = parseFlow({ ...base, steps: [{ title: 't', description: 'd', nodes: ['a'], edges: ['a->b'] }] });
  assert.deepEqual(exact.spec.steps[0].edges, ['a->b']);
});

test('flow: a step keeps only the node ids that exist, and vanishes if none do', () => {
  const { spec } = parseFlow({
    nodes: [node('a', 'A'), node('b', 'B')],
    edges: [edge('a', 'b')],
    steps: [
      { title: 'mixed', description: 'd', nodes: ['a', 'ghost'] },
      { title: 'all unknown', description: 'd', nodes: ['ghost1', 'ghost2'] },
    ],
  });
  assert.deepEqual(spec.steps.map((s) => s.title), ['mixed']);
  assert.deepEqual(spec.steps[0].nodes, ['a']);
});

test('flow: nodes beyond the limit are truncated away', () => {
  const ids = Array.from({ length: 30 }, (_, i) => 'n' + i);
  const { spec } = parseFlow({
    nodes: ids.map((id, i) => node(id, 'Node ' + i)),
    edges: ids.slice(1).map((id, i) => edge(ids[i], id)),
  });
  assert.equal(spec.nodes.length, 20);
  assert.equal(spec.edges.length, 19);
  assert.equal(spec.nodes.at(-1).id, 'n19');
  assert.equal(spec.edges.at(-1).to, 'n19');
});

test('flow: lenient inputs are normalised rather than rejected', () => {
  const { spec } = parseFlow({
    direction: 'tb',
    nodes: [{ ...node('a', 'x'.repeat(300)), kind: ' Decision ' }, node('b', 'B')],
    edges: [edge('a', 'b')],
  });
  assert.equal(spec.direction, 'TB');
  assert.equal(spec.nodes[0].kind, 'decision');
  assert.equal(spec.nodes[0].label.length, 120);

  // 不给 steps 时自动生成逐步讲解,所以每张图都能「上一步 / 下一步」。
  const auto = parseFlow({ nodes: [node('a', 'A'), node('b', 'B')], edges: [edge('a', 'b')] });
  assert.equal(auto.spec.steps, undefined);
  const walkthrough = buildFlowWalkthrough(auto.spec);
  assert.equal(walkthrough.length, 2);
  assert.deepEqual(walkthrough[0].edges, ['a->b']);
});

// =====================================================================
// 4. 提示词里的两个示例 + 主题
// =====================================================================

function guidanceText() {
  const sections = [];
  host.apply({ systemPrompt: { section: (s) => { sections.push(s); return () => {}; } } });
  assert.equal(sections.length, 1);
  return sections[0].text;
}

const fenced = (text, lang) => [...text.matchAll(new RegExp('```' + lang + '\\n([\\s\\S]*?)\\n```', 'g'))].map((m) => m[1]);

test('the flow example shown to the model parses, lays out and renders', () => {
  const [example] = fenced(guidanceText(), 'flow');
  assert.ok(example, 'prompt must contain a flow example');

  const { ok, spec } = parseFlowSpec(example);
  assert.equal(ok, true);
  assert.ok(spec.nodes.length >= 4);
  assert.ok(spec.edges.length >= 3);
  assert.ok(spec.steps.length >= 2);
  // 示例里的分步引用的节点必须都存在,否则会被静默剔除,示例就成了坏榜样。
  for (const step of spec.steps) assert.ok(step.nodes.length > 0, `step "${step.title}" lost all its nodes`);

  const layout = layoutFlowSpec(spec);
  assert.equal(layout.nodes.length, spec.nodes.length);
  assert.equal(layout.edges.length, spec.edges.length);
  assert.ok(renderFlowToSvgString(spec, { theme: 'light' }).startsWith('<svg'));
});

test('both examples survive a round trip through the real pipeline in both themes', () => {
  const text = guidanceText();

  const [chartExample] = fenced(text, 'chart');
  const chart = parseChartSpec(chartExample);
  assert.equal(chart.ok, true);
  for (const theme of ['light', 'dark']) {
    const svg = renderChart(chart.spec, { theme });
    assert.ok((svg.match(/<path/g) ?? []).length > 0, `chart/${theme} must draw`);
  }

  const [flowExample] = fenced(text, 'flow');
  const flow = parseFlowSpec(flowExample);
  assert.equal(flow.ok, true);
  for (const theme of ['light', 'dark']) {
    const svg = renderFlowToSvgString(flow.spec, { theme });
    assert.ok(svg.startsWith('<svg'), `flow/${theme} must render`);
    assert.ok(svg.includes('<path'), `flow/${theme} must draw connectors`);
  }
});

test('chart and flow use their own theme colours in dark mode', () => {
  const text = guidanceText();
  const chartSpec = parseChartSpec(fenced(text, 'chart')[0]).spec;
  const flowSpec = parseFlowSpec(fenced(text, 'flow')[0]).spec;

  // chart:单系列柱子用的是调色板首色。期望值同样取自产品导出的 token。
  const chartLight = paintedColors(renderChart(chartSpec, { theme: 'light' }));
  const chartDark = paintedColors(renderChart(chartSpec, { theme: 'dark' }));
  const lightBlue = getChartThemeTokens('light').palette[0].toUpperCase();
  const darkBlue = getChartThemeTokens('dark').palette[0].toUpperCase();
  assert.ok(chartLight.has(lightBlue) && !chartLight.has(darkBlue));
  assert.ok(chartDark.has(darkBlue) && !chartDark.has(lightBlue));

  // flow:节点的强调色按 kind 取(getFlowVisualTokens)。期望值直接取自产品导出的 token,
  // 这样测试只断言「画出来的颜色等于 token」,不把种类与颜色的对应关系抄进测试。
  const flowLight = paintedColors(renderFlowToSvgString(flowSpec, { theme: 'light' }));
  const flowDark = paintedColors(renderFlowToSvgString(flowSpec, { theme: 'dark' }));
  const lightTokens = getFlowVisualTokens('light').kindAccent;
  const darkTokens = getFlowVisualTokens('dark').kindAccent;
  const kinds = [...new Set(flowSpec.nodes.map((n) => n.kind))];
  assert.ok(kinds.length > 0);

  for (const kind of kinds) {
    const light = lightTokens[kind].accent.toUpperCase();
    const dark = darkTokens[kind].accent.toUpperCase();
    assert.notEqual(light, dark, `the ${kind} accent must differ between themes`);
    assert.ok(flowLight.has(light) && !flowLight.has(dark), `light flow must paint ${kind} in ${light}`);
    assert.ok(flowDark.has(dark) && !flowDark.has(light), `dark flow must paint ${kind} in ${dark}`);
  }
});

test('each card registers one host theme-change listener and reads the new theme after a broadcast', async () => {
  // 演示集 V2 原先写的是「已渲染的图不会自动变色」,那是 Step 4 时的旧行为;成员 A 在 Step 7 接入了主题订阅。
  //
  // 这条测试的效力边界:假 React 不会因为订阅回调而重渲染,所以「广播 → 重渲染」这一环这里验证不了,
  // 只能在实机上确认(V2)。这里验证的是它两端的可测部分:
  //   1. 卡片渲染时确实通过 ctx.on("theme/change") 注册了监听(把 ctx.on 拿掉,这条断言会失败);
  //   2. 监听被调用后,传给视图的 theme 反映的是新的宿主快照。
  // 注意第 2 点单独并不证明什么:假 useSyncExternalStore 每次渲染都重读快照,即使没有订阅也会得到新值。
  const bundle = await loadClientBundle();
  // 假 React 的 useSyncExternalStore 只取快照;这里让它也走订阅,ctx.on("theme/change") 才会真的被注册。
  bundle.react.useSyncExternalStore = (subscribe, getSnapshot) => {
    subscribe(() => {});
    return getSnapshot();
  };

  let active = 'light';
  const hostListeners = [];
  const registrations = [];
  bundle.exportsObj.apply({
    slots: {
      inject(slotName, factory) {
        assert.equal(slotName, SLOT_NAME);
        factory();
      },
      register(descriptor, component) {
        registrations.push({ descriptor, component });
        return () => {};
      },
    },
    theme: { getTheme: () => ({ active: { colorScheme: active } }) },
    on(event, listener) {
      assert.equal(event, 'theme/change', 'the plugin must only subscribe to theme changes');
      hostListeners.push(listener);
      return () => {};
    },
  });
  const card = (key) => registrations.find((r) => r.descriptor.key === key).component;
  const render = (key, code) => card(key)({ lang: key, code, streaming: false, children: 'FALLBACK' });
  const themePassedToView = (tree) =>
    findElement(tree, (n) => n.props?.spec && n.props?.theme).props.theme;

  assert.equal(themePassedToView(render('chart', VALID_CHART)), 'light');
  assert.equal(themePassedToView(render('flow', VALID_FLOW)), 'light');
  assert.equal(hostListeners.length, 2, 'each card must register one theme/change listener while mounted');

  // 宿主切到深色:快照先变,再广播事件。
  active = 'dark';
  for (const listener of hostListeners) listener();
  assert.equal(themePassedToView(render('chart', VALID_CHART)), 'dark');
  assert.equal(themePassedToView(render('flow', VALID_FLOW)), 'dark');
  assert.equal(render('chart', VALID_CHART).props['data-theme'], 'dark');
  assert.equal(render('flow', VALID_FLOW).props['data-theme'], 'dark');
});

test('without a host theme service the cards fall back to the DOM dark-theme attribute', async () => {
  // Web 端或宿主没暴露 theme 服务时:不订阅宿主事件,改为读 <body data-ds-dark-theme>。
  // 沙箱里没有 MutationObserver,所以这里只验证「渲染时按 DOM 判定主题」;
  // 「DOM 属性变化触发重渲染」那一环(产品用 body 上的 MutationObserver 兜底)同样只能在实机确认。
  const load = async (dark) => {
    const bundle = await loadClientBundle({
      globals: {
        document: {
          documentElement: { style: {}, lang: 'en', dataset: {} },
          body: { nodeType: 1, hasAttribute: (name) => dark && name === 'data-ds-dark-theme' },
        },
      },
    });
    const registrations = [];
    const ctx = {
      slots: {
        inject(slotName, factory) {
          assert.equal(slotName, SLOT_NAME);
          factory();
        },
        register(descriptor, component) {
          registrations.push({ descriptor, component });
          return () => {};
        },
      },
    };
    bundle.exportsObj.apply(ctx); // 没有 theme,也没有 on
    const card = (key) => registrations.find((r) => r.descriptor.key === key).component;
    const render = (key) => card(key)({ lang: key, code: key === 'chart' ? VALID_CHART : VALID_FLOW, streaming: false, children: 'FALLBACK' });
    return {
      chart: render('chart').props['data-theme'],
      flow: render('flow').props['data-theme'],
    };
  };

  assert.deepEqual(await load(false), { chart: 'light', flow: 'light' });
  assert.deepEqual(await load(true), { chart: 'dark', flow: 'dark' });
});
