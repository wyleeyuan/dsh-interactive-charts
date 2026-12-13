import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import * as echarts from 'echarts/core';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TitleComponent, TooltipComponent } from 'echarts/components';
import { LegacyGridContainLabel } from 'echarts/features';
import { SVGRenderer } from 'echarts/renderers';
import {
  createFakeDocument,
  findByMarker,
  findElement,
  loadClientBundle,
} from './helpers/client-bundle.mjs';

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

const rootDir = resolve(import.meta.dirname, '..');

function findChartView(tree) {
  return findElement(tree, (node) => typeof node.type === 'function' && node.props?.spec && 'typeOverride' in node.props);
}

function findFullscreenModal(tree) {
  return findElement(tree, (node) => typeof node.type === 'function' && typeof node.props?.onClose === 'function' && 'open' in node.props);
}

test('parseTableNumber handles formatted numbers and rejects non-numeric prose', async () => {
  const { parseTableNumber } = await import(resolve(rootDir, 'dist/schema/index.js'));

  assert.deepEqual(parseTableNumber('1,234.5'), { value: 1234.5, isPercent: false });
  assert.deepEqual(parseTableNumber('¥29.5'), { value: 29.5, isPercent: false });
  assert.deepEqual(parseTableNumber('-$12.25'), { value: -12.25, isPercent: false });
  assert.deepEqual(parseTableNumber('35%'), { value: 35, isPercent: true });
  assert.equal(parseTableNumber('N/A'), null);
  assert.equal(parseTableNumber('—'), null);
  assert.equal(parseTableNumber('12px'), null);
});

test('parseMarkdownTableToChartSpec extracts title, shared unit, time-series line type, and renders via ECharts', async () => {
  const { parseMarkdownTableToChartSpec, compileChartSpec } = await import(
    resolve(rootDir, 'dist/schema/index.js')
  );

  const md = `
### 2026 季度营收
| 季度 | 云服务 (M¥) | 企业版 (M¥) | 备注 |
| --- | ---: | ---: | --- |
| Q1 | 12.4 | 8.1 | 稳步增长 |
| Q2 | 18.2 | 10.6 | 新客签约 |
| Q3 | 22.8 | 13.4 | — |
| Q4 | 29.5 | 17.2 | 峰值 |
`;

  const spec = parseMarkdownTableToChartSpec(md);
  assert.ok(spec, 'should parse valid numeric Markdown table');
  assert.equal(spec.title, '2026 季度营收');
  assert.equal(spec.type, 'line', '4 quarters should infer line chart');
  assert.equal(spec.unit, 'M¥');
  assert.deepEqual(spec.xAxis, ['Q1', 'Q2', 'Q3', 'Q4']);
  assert.deepEqual(spec.series, [
    { name: '云服务', data: [12.4, 18.2, 22.8, 29.5] },
    { name: '企业版', data: [8.1, 10.6, 13.4, 17.2] },
  ]);

  // Verify real ECharts SSR rendering succeeds without throwing
  const chart = echarts.init(null, undefined, { renderer: 'svg', ssr: true, width: 600, height: 320 });
  try {
    chart.setOption({ ...compileChartSpec(spec, { theme: 'dark', includeTitle: true }), animation: false }, { notMerge: true });
    const svg = chart.renderToSVGString();
    assert.ok(svg.startsWith('<svg'));
    assert.ok(svg.includes('2026 季度营收'));
  } finally {
    chart.dispose();
  }
});

test('parseMarkdownTableToChartSpec infers pie chart for share tables, handles escaped pipes, and skips incomplete rows', async () => {
  const { parseMarkdownTableToChartSpec } = await import(resolve(rootDir, 'dist/schema/index.js'));

  const pieMd = `
| 模块 | 占比 |
| --- | ---: |
| Client \\| UI | 40% |
| Schema | 35% |
| Host | 25% |
| 待定 | — |
`;

  const spec = parseMarkdownTableToChartSpec(pieMd);
  assert.ok(spec);
  assert.equal(spec.type, 'pie');
  assert.equal(spec.unit, '%');
  assert.deepEqual(spec.xAxis, ['Client | UI', 'Schema', 'Host']);
  assert.deepEqual(spec.series, [{ name: '占比', data: [40, 35, 25] }]);

  // Pure text table returns null
  const textOnly = `
| 项目 | 负责人 |
| --- | --- |
| 前端 | 成员 A |
| 后端 | 成员 B |
`;
  assert.equal(parseMarkdownTableToChartSpec(textOnly), null);
});

test('ChartFenceCard parses Markdown tables inside chart fences while keeping invalid fallback', async () => {
  const bundle = await loadClientBundle();
  const ChartFenceCard = bundle.applyWithFakeSlots()[0].component;

  const mdFence = `
| 产品 | 销量 |
| --- | ---: |
| Alpha | 120 |
| Beta | 180 |
`;
  const tree = bundle.react.render(ChartFenceCard, {
    lang: 'chart',
    code: mdFence,
    streaming: false,
    children: 'FALLBACK',
  });
  assert.equal(tree.props['data-dsh-interactive-charts'], 'ready');
  const chartView = findChartView(tree);
  assert.ok(chartView, 'Markdown table in chart fence should mount ChartView');
  assert.equal(chartView.props.spec.type, 'bar');
  assert.deepEqual(JSON.parse(JSON.stringify(chartView.props.spec.xAxis)), ['Alpha', 'Beta']);

  // Non-table invalid string still falls back to children
  const fallback = bundle.react.render(ChartFenceCard, {
    lang: 'chart',
    code: 'plain text not json or table',
    streaming: false,
    children: 'FALLBACK',
  });
  assert.equal(fallback, 'FALLBACK');
});

test('dark and light themes align card surface, modal background, and matchMedia fallback', async () => {
  // 1. Dark mode via documentElement dataset.theme = 'dark'
  const datasetDoc = createFakeDocument({ dark: false });
  datasetDoc.documentElement.dataset = { theme: 'dark' };
  const dsBundle = await loadClientBundle({ globals: { document: datasetDoc } });
  const DarkCard = dsBundle.applyWithFakeSlots()[0].component;

  const props = {
    lang: 'chart',
    code: JSON.stringify({
      type: 'bar',
      title: 'Dark Check',
      xAxis: ['A', 'B'],
      series: [{ name: 'S', data: [10, 20] }],
    }),
    streaming: false,
    children: null,
  };

  let tree = dsBundle.react.render(DarkCard, props);
  assert.equal(tree.props['data-theme'], 'dark');
  assert.equal(tree.props.style.margin, undefined, 'root must keep no margin');
  assert.equal(findChartView(tree).props.theme, 'dark');

  // Open fullscreen modal -> dark fallback background must NOT be white (#FFFFFF)
  findByMarker(tree, 'open-fullscreen').props.onClick();
  tree = dsBundle.react.render(DarkCard, props);
  const modalEl = findFullscreenModal(tree);
  assert.equal(modalEl.props.theme, 'dark');
  const modalTree = dsBundle.react.render(modalEl.type, modalEl.props);
  assert.equal(modalTree.props['data-theme'], 'dark');
  const dialogDiv = modalTree.props.children;
  assert.ok(String(dialogDiv.props.style.background).includes('#111827'), 'dark modal should fall back to dark surface');
  assert.ok(String(dialogDiv.props.style.color).includes('#F3F4F6'), 'dark modal should fall back to light text');

  // 2. Dark mode via window.matchMedia('(prefers-color-scheme: dark)') fallback
  const mediaBundle = await loadClientBundle({ globals: { document: createFakeDocument({ dark: false }) } });
  mediaBundle.sandbox.window.matchMedia = (query) => ({
    matches: query === '(prefers-color-scheme: dark)',
  });
  const MediaCard = mediaBundle.applyWithFakeSlots()[0].component;
  const mediaTree = mediaBundle.react.render(MediaCard, props);
  assert.equal(mediaTree.props['data-theme'], 'dark');
  assert.equal(findChartView(mediaTree).props.theme, 'dark');

  // 3. Light mode modal uses #FFFFFF fallback
  const lightBundle = await loadClientBundle({ globals: { document: createFakeDocument({ dark: false }) } });
  const LightCard = lightBundle.applyWithFakeSlots()[0].component;
  let lightTree = lightBundle.react.render(LightCard, props);
  assert.equal(lightTree.props['data-theme'], 'light');
  findByMarker(lightTree, 'open-fullscreen').props.onClick();
  lightTree = lightBundle.react.render(LightCard, props);
  const lightModalTree = lightBundle.react.render(
    findFullscreenModal(lightTree).type,
    findFullscreenModal(lightTree).props
  );
  assert.ok(String(lightModalTree.props.children.props.style.background).includes('#FFFFFF'));
});

test('tableEnhancer attaches one-click convert button to numeric Markdown tables and skips internal/non-numeric tables', async () => {
  // Minimal DOM node tree for verifying DOM enhancement without jsdom
  class FakeEl {
    constructor(tag, text = '') {
      this.tagName = tag.toUpperCase();
      this.textContent = text;
      this.attrs = new Map();
      this.style = {};
      this.children = [];
      this.parentNode = null;
      this.listeners = new Map();
    }
    setAttribute(k, v) {
      this.attrs.set(k, String(v));
    }
    getAttribute(k) {
      return this.attrs.get(k) ?? null;
    }
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    insertBefore(newNode, refNode) {
      newNode.parentNode = this;
      const idx = this.children.indexOf(refNode);
      if (idx === -1) this.children.push(newNode);
      else this.children.splice(idx, 0, newNode);
      return newNode;
    }
    remove() {
      if (!this.parentNode) return;
      const idx = this.parentNode.children.indexOf(this);
      if (idx !== -1) this.parentNode.children.splice(idx, 1);
      this.parentNode = null;
    }
    addEventListener(type, fn) {
      this.listeners.set(type, fn);
    }
    click() {
      this.listeners.get('click')?.();
    }
    closest(selector) {
      let cur = this;
      while (cur) {
        if (selector === '[data-dsh-interactive-charts]' && cur.attrs.has('data-dsh-interactive-charts')) {
          return cur;
        }
        cur = cur.parentNode;
      }
      return null;
    }
    querySelectorAll(selector) {
      const results = [];
      const visit = (node) => {
        for (const child of node.children) {
          if (matches(child, selector)) results.push(child);
          visit(child);
        }
      };
      visit(this);
      return results;
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] ?? null;
    }
  }

  function matches(node, selector) {
    if (selector === 'table') return node.tagName === 'TABLE';
    if (selector === 'thead tr') return node.tagName === 'TR' && node.parentNode?.tagName === 'THEAD';
    if (selector === 'tbody tr') return node.tagName === 'TR' && node.parentNode?.tagName === 'TBODY';
    if (selector === 'tr') return node.tagName === 'TR';
    if (selector === 'th, td') return node.tagName === 'TH' || node.tagName === 'TD';
    return false;
  }

  function buildTable(headers, rows) {
    const table = new FakeEl('table');
    const thead = table.appendChild(new FakeEl('thead'));
    const htr = thead.appendChild(new FakeEl('tr'));
    for (const h of headers) htr.appendChild(new FakeEl('th', h));
    const tbody = table.appendChild(new FakeEl('tbody'));
    for (const r of rows) {
      const tr = tbody.appendChild(new FakeEl('tr'));
      for (const cell of r) tr.appendChild(new FakeEl('td', cell));
    }
    return table;
  }

  const head = new FakeEl('head');
  const body = new FakeEl('body');
  body.hasAttribute = () => false;

  const container = body.appendChild(new FakeEl('div'));
  const numericTable = container.appendChild(
    buildTable(['季度', '营收 (M¥)'], [['Q1', '12'], ['Q2', '18']])
  );
  const textTable = container.appendChild(
    buildTable(['名称', '状态'], [['任务 A', '完成'], ['任务 B', '进行中']])
  );
  const internalWrapper = container.appendChild(new FakeEl('div'));
  internalWrapper.setAttribute('data-dsh-interactive-charts', 'ready');
  const internalTable = internalWrapper.appendChild(
    buildTable(['季度', '数值'], [['Q1', '1'], ['Q2', '2']])
  );

  const fakeDoc = {
    documentElement: { style: {}, lang: 'zh-CN' },
    head,
    body,
    getElementById: () => null,
    createElement: (tag) => new FakeEl(tag),
  };

  const bundle = await loadClientBundle({ globals: { document: fakeDoc } });
  bundle.applyWithFakeSlots();

  assert.equal(numericTable.getAttribute('data-dsh-chart-table-enhanced'), 'true');
  assert.equal(textTable.getAttribute('data-dsh-chart-table-enhanced'), 'skip');
  assert.equal(internalTable.getAttribute('data-dsh-chart-table-enhanced'), 'skip');

  // Verify convert bar was inserted directly before numericTable
  const tableIdx = container.children.indexOf(numericTable);
  const convertBar = container.children[tableIdx - 1];
  assert.equal(convertBar.getAttribute('data-dsh-interactive-charts'), 'table-convert-bar');
  const convertBtn = convertBar.children[0];
  assert.equal(convertBtn.getAttribute('data-dsh-interactive-charts'), 'convert-table-btn');
  assert.equal(convertBtn.textContent, '转为交互图表');

  // Click convert button -> inserts interactive chart panel; click again -> removes it
  convertBtn.click();
  const panel = container.children.find(
    (el) => el.getAttribute('data-dsh-interactive-charts') === 'table-chart-panel'
  );
  assert.ok(panel, 'clicking convert button should insert table-chart-panel');
  assert.equal(convertBtn.textContent, '收起交互图表');

  convertBtn.click();
  const afterClose = container.children.find(
    (el) => el.getAttribute('data-dsh-interactive-charts') === 'table-chart-panel'
  );
  assert.equal(afterClose, undefined, 'clicking again should remove table-chart-panel');
  assert.equal(convertBtn.textContent, '转为交互图表');
});
