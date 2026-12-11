import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';

const rootDir = resolve(import.meta.dirname, '..');
const {
  CHART_THEMES,
  compileChartSpec,
  getChartThemeTokens,
} = await import(resolve(rootDir, 'dist/schema/index.js'));

function makeSampleSpec(overrides = {}) {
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

test('compileChartSpec compiles bar chart with GPT-style defaults and strict JSON safety', () => {
  const option = compileChartSpec(makeSampleSpec());

  // 100% JSON-serializable, no functions
  const serialized = JSON.stringify(option);
  assert.ok(serialized.length > 0);
  assert.equal(option.tooltip.renderMode, 'richText');
  assert.equal(option.tooltip.trigger, 'axis');
  assert.equal(option.tooltip.axisPointer.type, 'shadow');
  assert.equal(option.xAxis.boundaryGap, true);
  assert.deepEqual(option.xAxis.data, ['Q1', 'Q2', 'Q3', 'Q4']);
  assert.equal(option.yAxis.name, 'M USD');
  assert.equal(option.legend.show, true);
  assert.equal(option.title, undefined);
  assert.equal(option.series.length, 2);
  assert.equal(option.series[0].type, 'bar');
  assert.deepEqual(option.series[0].itemStyle.borderRadius, [6, 6, 0, 0]);
  assert.equal(option.series[0].stack, undefined);
});

test('compileChartSpec supports stacked bar and area charts', () => {
  const barOpt = compileChartSpec(makeSampleSpec({ type: 'bar', stacked: true }));
  assert.equal(barOpt.series[0].stack, 'total');
  assert.equal(barOpt.series[1].stack, 'total');

  const areaOpt = compileChartSpec(makeSampleSpec({ type: 'area', stacked: true }));
  assert.equal(areaOpt.series[0].type, 'line');
  assert.equal(areaOpt.series[0].stack, 'total');
  assert.equal(areaOpt.series[0].areaStyle.opacity, 0.22);
  assert.equal(areaOpt.xAxis.boundaryGap, false);
});

test('compileChartSpec compiles smooth line chart and hides legend for single series', () => {
  const option = compileChartSpec(
    makeSampleSpec({
      type: 'line',
      series: [{ name: 'Latency', data: [42, 38, 35, 31] }],
    })
  );

  assert.equal(option.legend.show, false);
  assert.equal(option.series[0].type, 'line');
  assert.equal(option.series[0].smooth, 0.25);
  assert.equal(option.series[0].showSymbol, false);
  assert.equal(option.series[0].areaStyle, undefined);
  assert.equal(option.tooltip.axisPointer.type, 'line');
});

test('compileChartSpec compiles pie chart for single-series and multi-series specs', () => {
  const singlePie = compileChartSpec(
    makeSampleSpec({
      type: 'pie',
      xAxis: ['Coffee', 'Tea', 'Juice'],
      unit: '%',
      series: [{ name: 'Share', data: [60, 25, 15] }],
    })
  );

  assert.equal(singlePie.tooltip.trigger, 'item');
  assert.equal(singlePie.tooltip.renderMode, 'richText');
  assert.ok(singlePie.tooltip.formatter.includes('%'));
  assert.equal(singlePie.xAxis, undefined);
  assert.equal(singlePie.yAxis, undefined);
  assert.equal(singlePie.series[0].type, 'pie');
  assert.deepEqual(singlePie.series[0].data, [
    { name: 'Coffee', value: 60 },
    { name: 'Tea', value: 25 },
    { name: 'Juice', value: 15 },
  ]);

  // Multi-series switched to pie aggregates each series total
  const multiPie = compileChartSpec(makeSampleSpec(), { typeOverride: 'pie' });
  assert.equal(multiPie.series[0].type, 'pie');
  assert.deepEqual(multiPie.series[0].data, [
    { name: 'Cloud', value: 81 },
    { name: 'Enterprise', value: 50 },
  ]);
});

test('compileChartSpec respects theme tokens for light and dark modes', () => {
  assert.deepEqual(Array.from(CHART_THEMES), ['light', 'dark']);
  const lightTokens = getChartThemeTokens('light');
  const darkTokens = getChartThemeTokens('dark');

  const lightOpt = compileChartSpec(makeSampleSpec(), { theme: 'light' });
  const darkOpt = compileChartSpec(makeSampleSpec(), { theme: 'dark' });

  assert.deepEqual(lightOpt.color, Array.from(lightTokens.palette));
  assert.deepEqual(darkOpt.color, Array.from(darkTokens.palette));
  assert.notEqual(lightOpt.tooltip.backgroundColor, darkOpt.tooltip.backgroundColor);
  assert.equal(darkOpt.tooltip.backgroundColor, darkTokens.tooltipBg);
  assert.equal(darkOpt.yAxis.splitLine.lineStyle.color, darkTokens.splitLine);
});

test('compileChartSpec handles typeOverride, missing xAxis fallback, and includeTitle option', () => {
  const overridden = compileChartSpec(
    makeSampleSpec({ type: 'bar', xAxis: undefined }),
    { typeOverride: 'area', includeTitle: true }
  );

  assert.equal(overridden.series[0].type, 'line');
  assert.equal(overridden.series[0].areaStyle.opacity, 0.22);
  assert.deepEqual(overridden.xAxis.data, ['#1', '#2', '#3', '#4']);
  assert.equal(overridden.title.text, 'Quarterly Revenue');
  assert.equal(overridden.title.subtext, 'FY 2026');

  // Invalid typeOverride falls back to spec.type
  const fallback = compileChartSpec(makeSampleSpec({ type: 'line' }), {
    typeOverride: 'radar',
  });
  assert.equal(fallback.series[0].type, 'line');
});
