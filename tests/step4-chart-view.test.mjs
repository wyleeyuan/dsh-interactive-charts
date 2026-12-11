import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  loadClientBundle,
  findByMarker,
  findElement,
  walk,
  createFakeDocument,
} from './helpers/client-bundle.mjs';

const rootDir = resolve(import.meta.dirname, '..');

// 这两条是「插件能否在 dsh 里生效」的前提,缺失时不会有任何其它测试失败,所以单独守住。
// 背景:没有 dsh.bundle 时插件被当成普通依赖安装,cordis.patch.yml 不会生效(见 DEV_LOG [Step 4])。
test('package manifest declares the bundle patch so dsh loads it as a profile layer', async () => {
  const pkg = JSON.parse(await readFile(resolve(rootDir, 'package.json'), 'utf8'));
  assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml', 'dsh.bundle.patch must point at the patch file');
  // patch 文件里插入的插件名必须就是本包名,否则激活时找不到入口
  const patch = await readFile(resolve(rootDir, 'cordis.patch.yml'), 'utf8');
  assert.ok(patch.includes(`name: ${pkg.name}`), `cordis.patch.yml must insert a row named ${pkg.name}`);
});

test('fence layer root sets no margin (the host block box owns spacing)', async () => {
  const { ChartFenceCard } = await setup();
  const card = ChartFenceCard({
    lang: 'chart',
    code: JSON.stringify(makeSpec()),
    streaming: false,
    children: null,
  });
  assert.equal(card.props.style.margin, undefined, 'layer root must not set margin');
  const streaming = ChartFenceCard({ lang: 'chart', code: '{}', streaming: true, children: null });
  assert.equal(streaming.props.style.margin, undefined, 'streaming layer root must not set margin');
});

function makeSpec(overrides = {}) {
  return {
    type: 'bar',
    title: 'Quarterly Revenue',
    subtitle: 'FY 2026',
    xAxis: ['Q1', 'Q2', 'Q3'],
    series: [{ name: 'Cloud', data: [12, 18, 22] }],
    ...overrides,
  };
}

async function setup(options) {
  const bundle = await loadClientBundle(options);
  const ChartFenceCard = bundle.applyWithFakeSlots()[0].component;
  return { ...bundle, ChartFenceCard };
}

/** 找到卡片里唯一的 ChartView 元素(函数类型且带 `spec` prop)。 */
function findChartView(tree) {
  let found = null;
  walk(tree, (node) => {
    if (found === null && typeof node.type === 'function' && node.props?.spec) {
      found = node;
      return true;
    }
    return false;
  });
  return found;
}

/** 渲染卡片并返回其 ChartView 的 `theme` prop。 */
function renderedTheme(ChartFenceCard) {
  const card = ChartFenceCard({
    lang: 'chart',
    code: JSON.stringify(makeSpec()),
    streaming: false,
    children: null,
  });
  return findChartView(card)?.props.theme;
}

function textNodes(tree) {
  const texts = [];
  walk(tree, (node) => {
    if (typeof node.type === 'string' && typeof node.props?.children === 'string') texts.push(node.props.children);
  });
  return texts;
}

test('streaming fence renders a skeleton placeholder instead of parsing the code', async () => {
  const { ChartFenceCard } = await setup();

  // 故意给出完整合法的 JSON:流式期间即使 code 已完整也不应渲染图表。
  const tree = ChartFenceCard({
    lang: 'chart',
    code: JSON.stringify(makeSpec()),
    streaming: true,
    children: 'FALLBACK',
  });

  assert.equal(tree.props['data-dsh-interactive-charts'], 'streaming');
  // 骨架屏是流式卡片里唯一的函数类型子元素(尚未执行),需调用后再遍历其子树。
  const skeletonElement = findElement(tree, (node) => typeof node.type === 'function');
  assert.ok(skeletonElement, 'streaming card should contain a skeleton');
  const animatedBlocks = [];
  walk(skeletonElement.type(skeletonElement.props), (node) => {
    if (typeof node.type === 'string' && node.props?.style?.animation) animatedBlocks.push(node);
  });
  // 1 个标题条 + 6 根柱形占位
  assert.equal(animatedBlocks.length, 7, 'skeleton should be a title bar plus six placeholder bars');
  assert.equal(findByMarker(tree, 'canvas'), null, 'streaming must not mount a chart');
  assert.equal(findChartView(tree), null, 'streaming must not mount ChartView');
});

test('ready card shows title and subtitle and mounts ChartView with the sanitized spec', async () => {
  const { ChartFenceCard } = await setup();

  const tree = ChartFenceCard({
    lang: 'chart',
    code: JSON.stringify(makeSpec({ unknownField: 'must be dropped' })),
    streaming: false,
    children: 'FALLBACK',
  });

  assert.equal(tree.props['data-dsh-interactive-charts'], 'ready');
  const texts = textNodes(tree);
  assert.ok(texts.includes('Quarterly Revenue'), `title missing in ${JSON.stringify(texts)}`);
  assert.ok(texts.includes('FY 2026'), `subtitle missing in ${JSON.stringify(texts)}`);

  const chartView = findChartView(tree);
  assert.ok(chartView, 'ready card should mount ChartView');
  assert.equal('unknownField' in chartView.props.spec, false, 'spec must be sanitized before reaching ChartView');
  // 对象由 vm 沙箱的 realm 创建,原型与本 realm 不同,故经 JSON 往返后再做结构比较。
  assert.deepEqual(JSON.parse(JSON.stringify(chartView.props.spec)), makeSpec());
});

test('card without a title renders no empty title row', async () => {
  const { ChartFenceCard } = await setup();
  const tree = ChartFenceCard({
    lang: 'chart',
    code: JSON.stringify({ type: 'pie', series: [{ name: 'Share', data: [1, 2] }] }),
    streaming: false,
    children: null,
  });
  assert.equal(tree.props['data-dsh-interactive-charts'], 'ready');
  const texts = textNodes(tree);
  assert.equal(texts.some((t) => t.trim() === ''), false, 'no blank text nodes expected');
});

test('card falls back to children when the spec violates the protocol', async () => {
  const { ChartFenceCard } = await setup();

  const invalid = [
    '{not valid json',
    JSON.stringify({ type: 'scatter', series: [{ name: 'A', data: [1] }] }),
    JSON.stringify({ type: 'bar', series: [] }),
    JSON.stringify({ type: 'bar', series: [{ name: 'A', data: ['x'] }] }),
  ];
  for (const code of invalid) {
    const result = ChartFenceCard({ lang: 'chart', code, streaming: false, children: 'FALLBACK' });
    assert.equal(result, 'FALLBACK', `expected fallback for ${code}`);
  }
  // 没有 children 时返回 null 而不是抛错。
  const bare = ChartFenceCard({ lang: 'chart', code: 'nope', streaming: false, children: undefined });
  assert.equal(bare, null);
});

test('ChartView degrades in place when echarts init fails on its container', async () => {
  const { ChartFenceCard, react } = await setup();
  const chartView = findChartView(
    ChartFenceCard({
      lang: 'chart',
      code: JSON.stringify(makeSpec()),
      streaming: false,
      children: null,
    })
  );
  const ChartView = chartView.type;

  // 渲染 ChartView 本身,并模拟 React 把 DOM 节点挂到容器 ref 上。
  const initial = react.render(ChartView, chartView.props);
  assert.ok(findByMarker(initial, 'canvas'), 'ChartView should render a canvas host');
  assert.equal(findByMarker(initial, 'error'), null);
  // 这个假 DOM 没有 getContext:bundle 内联的真实 echarts 在 init 时会抛错。
  react.refAt(0).current = { clientWidth: 600, clientHeight: 320 };

  // init 抛错必须被就地捕获,不得冒泡到卡片区。
  assert.doesNotThrow(() => react.flushEffects());

  // 错误状态写入后重渲染:画布隐藏、占位显示,二者不重叠。
  const after = react.render(ChartView, chartView.props);
  assert.equal(findByMarker(after, 'canvas').props.style.display, 'none');
  const errorHost = findByMarker(after, 'error');
  assert.ok(errorHost, 'an error placeholder should be rendered');
  assert.match(String(errorHost.props.children), /图表初始化失败/);
});

test('ChartView survives a container that is never sized', async () => {
  const { ChartFenceCard, react } = await setup();
  const chartView = findChartView(
    ChartFenceCard({
      lang: 'chart',
      code: JSON.stringify(makeSpec()),
      streaming: false,
      children: null,
    })
  );
  const ChartView = chartView.type;
  const tree = react.render(ChartView, chartView.props);

  // 不挂 DOM(ref 保持 null):挂载 effect 应当安全跳过,不抛错。
  assert.doesNotThrow(() => react.flushEffects());
  assert.ok(findByMarker(tree, 'canvas'));
});

// 未覆盖(需实机验证,见 DEV_LOG Step 4):
// 主题服务分支:`resolveChartTheme` 优先读 `ctx.theme.getTheme()`,但入口尚未调用
// `configureChartTheme`(挂载方式待定),从 bundle 外部无法注入主题服务。
test('theme follows the host dark-mode body marker', async () => {
  const dark = await setup({ globals: { document: createFakeDocument({ dark: true }) } });
  assert.equal(renderedTheme(dark.ChartFenceCard), 'dark');

  const notDark = await setup({ globals: { document: createFakeDocument({ dark: false }) } });
  assert.equal(renderedTheme(notDark.ChartFenceCard), 'light');
});

test('theme defaults to light when no document exists', async () => {
  const light = await setup();
  assert.equal(renderedTheme(light.ChartFenceCard), 'light');
});
