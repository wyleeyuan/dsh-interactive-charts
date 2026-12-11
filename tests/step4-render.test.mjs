/**
 * 真实渲染集成测试:把 `compileChartSpec` 的产出交给真实的 echarts 渲染。
 *
 * Step 3 的单测只验证 Option 的 JSON 结构;这里验证的是"这份 Option 在 echarts 6.1.0 下
 * 确实能画出东西"。使用 SSR 模式(`renderer: 'svg', ssr: true`),不需要 DOM。
 *
 * 注册清单必须与 `src/client/ChartView.tsx` 保持一致,否则测的就不是产品实际使用的配置。
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import * as echarts from 'echarts/core';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TitleComponent, TooltipComponent } from 'echarts/components';
import { LegacyGridContainLabel } from 'echarts/features';
import { SVGRenderer } from 'echarts/renderers';

const rootDir = resolve(import.meta.dirname, '..');
const { compileChartSpec, parseChartSpec, getChartThemeTokens } = await import(resolve(rootDir, 'dist/schema/index.js'));

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
  LegacyGridContainLabel,
  // 产品用 CanvasRenderer;SSR 只能输出 SVG,故此处换成 SVGRenderer,其余清单一致。
  SVGRenderer,
]);

const WIDTH = 600;
const HEIGHT = 320;

/** 渲染并返回 SVG 字符串;同时收集渲染过程中打印的 ECharts 告警。 */
function renderToSvg(spec, options) {
  const warnings = [];
  const originalWarn = console.warn;
  const originalError = console.error;
  const capture = (...args) => warnings.push(args.map(String).join(' '));
  console.warn = capture;
  console.error = capture;
  try {
    const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: WIDTH, height: HEIGHT });
    try {
      chart.setOption(compileChartSpec(spec, options), { notMerge: true });
      return { svg: chart.renderToSVGString(), warnings };
    } finally {
      chart.dispose();
    }
  } finally {
    console.warn = originalWarn;
    console.error = originalError;
  }
}

function sampleSpec(overrides = {}) {
  return {
    type: 'bar',
    title: 'Quarterly Revenue',
    subtitle: 'FY 2026',
    xAxis: ['Q1', 'Q2', 'Q3', 'Q4'],
    unit: 'M USD',
    series: [
      { name: 'Cloud', data: [12, 18, 22, 29] },
      { name: 'Enterprise', data: [8, 11, 14, 17] },
    ],
    ...overrides,
  };
}

test('compiled options render with real echarts for every chart type and theme', () => {
  const cases = [
    ['bar', sampleSpec({ type: 'bar' })],
    ['bar stacked', sampleSpec({ type: 'bar', stacked: true })],
    ['line', sampleSpec({ type: 'line' })],
    ['area', sampleSpec({ type: 'area' })],
    ['area stacked', sampleSpec({ type: 'area', stacked: true })],
    ['pie', sampleSpec({ type: 'pie' })],
  ];

  for (const [label, spec] of cases) {
    for (const theme of ['light', 'dark']) {
      const { svg, warnings } = renderToSvg(spec, { theme });
      const paths = (svg.match(/<path/g) ?? []).length;
      assert.ok(svg.startsWith('<svg'), `${label}/${theme}: expected an <svg> document`);
      assert.ok(svg.includes(`width="${WIDTH}"`) && svg.includes(`height="${HEIGHT}"`), `${label}/${theme}: wrong size`);
      assert.ok(paths > 0, `${label}/${theme}: expected vector paths to be drawn, got ${paths}`);
      assert.deepEqual(warnings, [], `${label}/${theme}: echarts printed warnings`);
    }
  }
});

test('a spec parsed from fence source renders end to end', () => {
  // 模拟真实链路:模型输出的围栏源码 → parseChartSpec 清洗 → compileChartSpec → echarts。
  const fenceSource = JSON.stringify({
    type: 'line',
    title: 'Latency',
    unit: 'ms',
    xAxis: ['p50', 'p90', 'p99'],
    series: [{ name: 'API', data: [42, 138, 310] }],
    // 模型可能夹带的非法字段与脏数据
    color: ['#ff0000'],
    animation: false,
  }).replace('"data":[42,138,310]', '"data":[42,"oops",138,null,310]');

  const parsed = parseChartSpec(fenceSource);
  assert.equal(parsed.ok, true);
  const { svg, warnings } = renderToSvg(parsed.spec, { theme: 'light' });

  assert.ok((svg.match(/<path/g) ?? []).length > 0);
  assert.deepEqual(warnings, []);
  // 脏数据点被剔除,仅保留 3 个有效数值
  assert.deepEqual(parsed.spec.series[0].data, [42, 138, 310]);
});

test('typeOverride re-renders the same spec as another chart type', () => {
  const spec = sampleSpec({ type: 'bar' });
  const asPie = normalizeInstanceIds(renderToSvg(spec, { typeOverride: 'pie' }).svg);
  const asLine = normalizeInstanceIds(renderToSvg(spec, { typeOverride: 'line' }).svg);
  const asBar = normalizeInstanceIds(renderToSvg(spec).svg);

  assert.ok((asPie.match(/<path/g) ?? []).length > 0);
  assert.notEqual(asPie, asLine, 'pie and line must produce different output');
  assert.notEqual(asLine, asBar, 'line and bar must produce different output');
  // 相同输入的渲染是确定的(归一化实例 id 后逐字节一致)。
  assert.equal(asBar, normalizeInstanceIds(renderToSvg(spec).svg));
});

/**
 * 归一化 zrender 的实例 id。它出现在 CSS 类名里且两段数字都随实例递增
 * (`zr0-cls-0`、`zr1-cls-2`…),不归一化的话每次渲染的字符串都不同。
 */
function normalizeInstanceIds(svg) {
  return svg.replace(/\bzr\d+-cls-\d+\b/g, 'zrX-cls-Y');
}

test('theme tokens are the colors that actually get painted', () => {
  const spec = sampleSpec({ type: 'line' });

  for (const theme of ['light', 'dark']) {
    const tokens = getChartThemeTokens(theme);
    const svg = renderToSvg(spec, { theme }).svg;
    const painted = new Set((svg.match(/#[0-9a-fA-F]{6}\b/g) ?? []).map((color) => color.toUpperCase()));

    // 调色板、次级文字、分隔线、轴线都应原样出现在输出里。
    for (const token of [...tokens.palette.slice(0, 2), tokens.textSecondary, tokens.splitLine, tokens.axisLine]) {
      assert.ok(painted.has(token.toUpperCase()), `${theme}: expected ${token} to be painted; got ${[...painted].join(' ')}`);
    }
    // 不应出现另一主题的专属颜色。
    const other = getChartThemeTokens(theme === 'dark' ? 'light' : 'dark');
    assert.equal(painted.has(other.palette[0].toUpperCase()), false, `${theme}: leaked other theme's palette`);
  }
});

test('includeTitle draws the title text into the chart', () => {
  const spec = sampleSpec();
  const withTitle = renderToSvg(spec, { includeTitle: true }).svg;
  const withoutTitle = renderToSvg(spec, { includeTitle: false }).svg;

  assert.ok(withTitle.includes('Quarterly Revenue'), 'title text should be present');
  assert.ok(withTitle.includes('FY 2026'), 'subtitle text should be present');
  assert.equal(withoutTitle.includes('Quarterly Revenue'), false, 'title must be omitted by default');
});
