import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import * as echarts from 'echarts/core';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TitleComponent, TooltipComponent } from 'echarts/components';
import { LegacyGridContainLabel } from 'echarts/features';
import { SVGRenderer } from 'echarts/renderers';

const rootDir = resolve(import.meta.dirname, '..');
const host = await import(resolve(rootDir, 'dist/host/index.js'));
const { CHART_TYPES, CHART_SPEC_LIMITS, parseChartSpec, compileChartSpec } = await import(
  resolve(rootDir, 'dist/schema/index.js')
);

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

/** 用假 ctx 执行 `apply`,返回注册的分段。 */
function applyWithFakeHost(overrides = {}) {
  const sections = [];
  host.apply({
    systemPrompt: {
      section(section) {
        sections.push(section);
        return () => {};
      },
    },
    ...overrides,
  });
  return sections;
}

/** 走一遍真实链路:JSON 源码 → parseChartSpec → compileChartSpec → echarts,返回 SVG 文本。 */
function renderFence(fenceSource) {
  const parsed = parseChartSpec(fenceSource);
  if (!parsed.ok) return { ok: false, stage: parsed.error.stage };
  const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 600, height: 320 });
  try {
    chart.setOption(compileChartSpec(parsed.spec), { notMerge: true });
    return { ok: true, svg: chart.renderToSVGString() };
  } finally {
    chart.dispose();
  }
}

const drawnLabels = (svg) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);

test('host entry keeps the export shape the dsh loader requires', () => {
  assert.equal(host.name, 'dsh-interactive-charts');
  assert.equal(typeof host.apply, 'function');
  // 加载器优先取默认导出:一旦有 default,同模块的具名 inject 会被忽略,插件将静默等待、永不激活。
  assert.equal('default' in host, false, 'host entry must not have a default export');
  assert.deepEqual(Array.from(host.inject), ['systemPrompt']);
});

test('apply registers exactly one prompt section with safe settings', () => {
  const sections = applyWithFakeHost();
  assert.equal(sections.length, 1);
  const [section] = sections;

  assert.equal(section.name, host.PROMPT_SECTION_NAME);
  assert.ok(section.name.startsWith('plugin:dsh-interactive-charts:'), 'name must be namespaced');
  assert.ok(Number.isFinite(section.order), 'order must be a finite number');
  // 宿主内置分段的顺序值;外部取值不应与它们相同,否则按名字决胜,行为不可控。
  for (const builtin of [-1000, 0, 500, 600, 800, 900, 1000, 3100, 5000, 9000, 9900, 10000, 10100, 10200]) {
    assert.notEqual(section.order, builtin, `order must not equal a built-in section order (${builtin})`);
  }
  // 提示词里是 JSON;宿主插值遇到未知的 {{…}} 会让每次模型请求都失败,且没有转义语法。
  assert.equal(section.interpolate, false);
  assert.equal(typeof section.text, 'string');
  assert.ok(section.text.length > 0);
  // 双保险:即使以后有人改了 interpolate,文本本身也不能触发插值。
  assert.equal(section.text.includes('{{'), false);
  assert.equal(section.complete, undefined, 'must not replace the whole system prompt');
});

test('apply is safe to call without a usable host context', () => {
  assert.doesNotThrow(() => host.apply());
  assert.doesNotThrow(() => host.apply(undefined));
  assert.doesNotThrow(() => host.apply({}));
  assert.doesNotThrow(() => host.apply({ systemPrompt: null }));
  assert.doesNotThrow(() => host.apply({ systemPrompt: {} }));
});

test('prompt text states the protocol using the schema constants', () => {
  const [{ text }] = applyWithFakeHost();

  for (const type of CHART_TYPES) assert.ok(text.includes(`\`${type}\``), `missing type ${type}`);
  assert.ok(text.includes(String(CHART_SPEC_LIMITS.maxSeries)), 'must state the series limit');
  assert.ok(text.includes(String(CHART_SPEC_LIMITS.maxDataPoints)), 'must state the data-point limit');
  assert.ok(text.includes(String(CHART_SPEC_LIMITS.maxStringLength)), 'must state the string limit');
  for (const field of ['type', 'series', 'title', 'subtitle', 'xAxis', 'unit', 'stacked']) {
    assert.ok(text.includes(`\`${field}\``), `missing field ${field}`);
  }
  // 用户要求的两条行为约束:图表文字跟随用户语言;不适合出图时用表格。
  assert.match(text, /language the user is writing in/);
  assert.match(text, /use a table instead/);
  // 实机回归发现的问题(Step 8,演示 Prompt N3):只有三个数、用户只说「列一下」,模型仍然画了柱状图。
  // 提示词必须写明数据点的门槛,并把「只要求列出」明确排除在外。
  assert.match(text, /at least four data points in every series/);
  assert.match(text, /listing is not a request for a chart/);
  assert.match(text, /short list of up to three values/);
});

test('the example shown to the model is a valid chart that really renders', () => {
  const [{ text }] = applyWithFakeHost();
  const examples = [...text.matchAll(/```chart\n([\s\S]*?)\n```/g)];
  assert.equal(examples.length, 1, 'the prompt should contain exactly one chart example');

  // 走与前端一致的链路,保证示例不是「看起来对」。
  const result = renderFence(examples[0][1]);
  assert.equal(result.ok, true, 'the example must pass parseChartSpec');
  assert.ok((result.svg.match(/<path/g) ?? []).length > 0, 'the example must draw something');

  const parsed = parseChartSpec(examples[0][1]).spec;
  assert.equal(parsed.type, 'bar');
  assert.equal(parsed.series.length, 2);
  assert.deepEqual(parsed.series[0].data, [12, 18, 22, 29]);
  assert.deepEqual(parsed.xAxis, ['Q1', 'Q2', 'Q3', 'Q4']);
  assert.equal(parsed.unit, 'M USD');
});

// 提示词里每一条「这样做会出问题」的说法,都对应一次真实渲染的实测结果。
// 清洗器或编译器的行为变了、提示词的说法过时时,这里会失败。
test('every hazard the prompt warns about really happens', () => {
  const [{ text }] = applyWithFakeHost();

  // 1. 非数字的 data 会被删除,导致后面的点错位
  {
    const { svg } = renderFence(JSON.stringify({ type: 'bar', xAxis: ['a', 'b', 'c'], series: [{ name: 'A', data: [1, null, 3] }] }));
    const cats = drawnLabels(svg).filter((t) => /^[a-z]$/.test(t));
    assert.deepEqual(cats, ['a', 'b'], 'a removed data point must shift later points under the wrong label');
    assert.match(text, /silently removed, which shifts every later point/);
  }

  // 2. xAxis 里的数字会被删除,后面的标签左移
  {
    const parsed = parseChartSpec(JSON.stringify({ type: 'bar', xAxis: ['Jan', 42, 'Feb', 'Mar'], series: [{ name: 'A', data: [1, 2, 3, 4] }] }));
    assert.deepEqual(parsed.spec.xAxis, ['Jan', 'Feb', 'Mar'], 'numeric xAxis entries must be dropped');
    assert.match(text, /including years \(`"2024"`, not `2024`\)/);
  }

  // 3. 年份写成数字时,标签整体丢失
  {
    const parsed = parseChartSpec(JSON.stringify({ type: 'bar', xAxis: [2021, 2022, 2023], series: [{ name: 'A', data: [1, 2, 3] }] }));
    assert.equal(parsed.spec.xAxis, undefined);
    const { svg } = renderFence(JSON.stringify({ type: 'bar', xAxis: [2021, 2022], series: [{ name: 'A', data: [1, 2] }] }));
    assert.deepEqual(drawnLabels(svg).filter((t) => t.startsWith('#')), ['#1', '#2']);
  }

  // 4. 饼图里的负值会被删除
  {
    const source = JSON.stringify({ type: 'pie', xAxis: ['a', 'b'], series: [{ name: 'S', data: [-1, 2] }] });
    const { svg } = renderFence(source);
    assert.equal((svg.match(/ecmeta_ssr_type="chart"/g) ?? []).length, 1, 'the negative slice must vanish');
    assert.ok(drawnLabels(svg).includes('b: 100%'), 'the remaining slice must be rescaled to 100%');
    assert.match(text, /a negative value is removed from the pie/);
  }

  // 5. 全零饼图画出整环,却标着 0%
  {
    const { svg } = renderFence(JSON.stringify({ type: 'pie', xAxis: ['a', 'b'], series: [{ name: 'S', data: [0, 0] }] }));
    assert.equal((svg.match(/ecmeta_ssr_type="chart"/g) ?? []).length, 2, 'a full ring must be drawn');
    assert.ok(drawnLabels(svg).includes('a: 0%'));
    assert.match(text, /all-zero data draws a full ring labelled 0%/);
  }

  // 6. 不支持的 type 会让整个代码块退回普通代码块
  {
    assert.equal(renderFence(JSON.stringify({ type: 'scatter', series: [{ name: 'A', data: [1, 2] }] })).ok, false);
    assert.equal(renderFence(JSON.stringify({ type: 'Bar', series: [{ name: 'A', data: [1, 2] }] })).ok, false);
    assert.match(text, /Lowercase only; any other value is rejected/);
  }

  // 7. 样式字段被忽略
  {
    const parsed = parseChartSpec(JSON.stringify({ type: 'bar', color: ['#f00'], tooltip: {}, series: [{ name: 'A', data: [1] }] }));
    assert.equal('color' in parsed.spec, false);
    assert.equal('tooltip' in parsed.spec, false);
    assert.match(text, /Styling fields/);
  }
});
