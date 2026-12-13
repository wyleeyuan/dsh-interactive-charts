import * as echarts from 'echarts/core';
import type { EChartsType } from 'echarts/core';
import {
  CHART_TYPES,
  compileChartSpec,
  parseTableGridToChartSpec,
  type ChartSpec,
  type ChartTheme,
  type ChartType,
} from '../schema/index.js';
import { exportChartAsPng, exportChartAsSvg } from './exportChart.js';
import { injectGlobalStyles } from './styles.js';
import { getCurrentChartTheme, subscribeChartTheme } from './useChartTheme.js';

const ENHANCED_ATTR = 'data-dsh-chart-table-enhanced';
const CHART_TYPE_LABELS: Record<ChartType, string> = {
  bar: '柱状',
  line: '折线',
  area: '面积',
  pie: '饼图',
};

function readRowCells(tr: Element): string[] {
  const cells = Array.from(tr.querySelectorAll('th, td'));
  return cells.map((cell) => (cell.textContent ?? '').trim());
}

/**
 * 从语义化 HTML `<table>` 提取表头与数据行，不依赖宿主特定 CSS 类名。
 */
export function extractTableGrid(table: Element): { headers: string[]; rows: string[][] } | null {
  const theadRow = table.querySelector('thead tr');
  let headers: string[] = [];
  let bodyRows: Element[] = [];

  if (theadRow) {
    headers = readRowCells(theadRow);
    bodyRows = Array.from(table.querySelectorAll('tbody tr'));
  } else {
    const allRows = Array.from(table.querySelectorAll('tr'));
    if (allRows.length < 2) return null;
    headers = readRowCells(allRows[0]);
    bodyRows = allRows.slice(1);
  }

  if (headers.length < 2 || bodyRows.length < 1) return null;
  const rows = bodyRows.map(readRowCells).filter((cells) => cells.length >= 2);
  if (rows.length === 0) return null;
  return { headers, rows };
}

function applyPanelTheme(panel: HTMLElement, theme: ChartTheme): void {
  const isDark = theme === 'dark';
  panel.setAttribute('data-theme', theme);
  panel.style.border = isDark
    ? '1px solid var(--dsw-alias-border-l3, rgba(241, 245, 249, 0.16))'
    : '1px solid var(--dsw-alias-border-l3, rgba(15, 23, 42, 0.14))';
  panel.style.background = isDark
    ? 'var(--dsw-alias-bg-secondary, rgba(17, 24, 39, 0.6))'
    : 'var(--dsw-alias-bg-secondary, rgba(255, 255, 255, 0.85))';
  panel.style.color = isDark
    ? 'var(--dsw-alias-text-primary, #F3F4F6)'
    : 'var(--dsw-alias-text-primary, #111827)';
}

function styleButton(btn: HTMLButtonElement, theme: ChartTheme, active = false): void {
  const isDark = theme === 'dark';
  const border = isDark
    ? 'var(--dsw-alias-border-l4, rgba(241, 245, 249, 0.2))'
    : 'var(--dsw-alias-border-l4, rgba(15, 23, 42, 0.16))';
  const activeBg = isDark
    ? 'var(--dsw-alias-bg-subtle, rgba(241, 245, 249, 0.14))'
    : 'var(--dsw-alias-bg-subtle, rgba(15, 23, 42, 0.08))';
  btn.style.border = `1px solid ${border}`;
  btn.style.borderRadius = '8px';
  btn.style.padding = '3px 9px';
  btn.style.fontSize = '12px';
  btn.style.lineHeight = '1.4';
  btn.style.background = active ? activeBg : 'transparent';
  btn.style.color = 'inherit';
  btn.style.fontWeight = active ? '600' : '400';
  btn.style.cursor = 'pointer';
}

function createInteractiveTablePanel(
  spec: ChartSpec,
  onClose: () => void
): { element: HTMLElement; dispose: () => void } {
  const panel = document.createElement('div');
  panel.setAttribute('data-dsh-interactive-charts', 'table-chart-panel');
  panel.style.borderRadius = '12px';
  panel.style.padding = '14px';
  panel.style.marginBottom = '10px';

  const header = document.createElement('div');
  header.style.display = 'flex';
  header.style.alignItems = 'center';
  header.style.justifyContent = 'space-between';
  header.style.flexWrap = 'wrap';
  header.style.gap = '8px';
  header.style.marginBottom = '10px';

  const titleEl = document.createElement('div');
  titleEl.style.fontSize = '13px';
  titleEl.style.fontWeight = '600';
  titleEl.textContent = spec.title || '表格数据可视化';
  header.appendChild(titleEl);

  const toolbar = document.createElement('div');
  toolbar.style.display = 'flex';
  toolbar.style.alignItems = 'center';
  toolbar.style.flexWrap = 'wrap';
  toolbar.style.gap = '6px';
  header.appendChild(toolbar);

  let activeType: ChartType = spec.type;
  let chart: EChartsType | null = null;
  let resizeObserver: ResizeObserver | null = null;

  const typeButtons = new Map<ChartType, HTMLButtonElement>();
  for (const chartType of CHART_TYPES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('data-dsh-interactive-charts', `table-type-${chartType}`);
    btn.textContent = CHART_TYPE_LABELS[chartType];
    btn.addEventListener('click', () => {
      activeType = chartType;
      renderChart();
    });
    typeButtons.set(chartType, btn);
    toolbar.appendChild(btn);
  }

  const pngBtn = document.createElement('button');
  pngBtn.type = 'button';
  pngBtn.setAttribute('data-dsh-interactive-charts', 'table-export-png');
  pngBtn.textContent = 'PNG';
  pngBtn.addEventListener('click', () => {
    exportChartAsPng(chart, spec, getCurrentChartTheme());
  });
  toolbar.appendChild(pngBtn);

  const svgBtn = document.createElement('button');
  svgBtn.type = 'button';
  svgBtn.setAttribute('data-dsh-interactive-charts', 'table-export-svg');
  svgBtn.textContent = 'SVG';
  svgBtn.addEventListener('click', () => {
    exportChartAsSvg(spec, { theme: getCurrentChartTheme(), typeOverride: activeType });
  });
  toolbar.appendChild(svgBtn);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.setAttribute('data-dsh-interactive-charts', 'table-close-chart');
  closeBtn.textContent = '收起图表';
  closeBtn.addEventListener('click', onClose);
  toolbar.appendChild(closeBtn);

  const canvasHost = document.createElement('div');
  canvasHost.setAttribute('data-dsh-interactive-charts', 'table-canvas');
  canvasHost.style.width = '100%';
  canvasHost.style.height = '300px';

  panel.appendChild(header);
  panel.appendChild(canvasHost);

  const renderChart = () => {
    const theme = getCurrentChartTheme();
    applyPanelTheme(panel, theme);
    for (const [chartType, btn] of typeButtons.entries()) {
      const isActive = chartType === activeType;
      btn.setAttribute('aria-pressed', String(isActive));
      styleButton(btn, theme, isActive);
    }
    styleButton(pngBtn, theme, false);
    styleButton(svgBtn, theme, false);
    styleButton(closeBtn, theme, false);

    if (!chart) {
      try {
        chart = echarts.init(canvasHost, undefined, { renderer: 'canvas' });
        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => {
            if (canvasHost.clientWidth > 0 && canvasHost.clientHeight > 0) {
              chart?.resize();
            }
          });
          resizeObserver.observe(canvasHost);
        }
      } catch {
        canvasHost.textContent = '图表初始化失败';
        return;
      }
    }

    try {
      chart.setOption(compileChartSpec(spec, { theme, typeOverride: activeType }), { notMerge: true });
    } catch {
      canvasHost.textContent = '图表渲染失败';
    }
  };

  const unsubTheme = subscribeChartTheme(renderChart);
  renderChart();

  return {
    element: panel,
    dispose() {
      unsubTheme();
      resizeObserver?.disconnect();
      chart?.dispose();
      chart = null;
    },
  };
}

/**
 * 为单个数值型 Markdown `<table>` 挂载「转为交互图表」一键按钮。
 * 若表格属于本插件内部卡片、已处理或不含足够数值列，则安全跳过。
 */
export function enhanceMarkdownTable(table: Element): boolean {
  if (table.getAttribute(ENHANCED_ATTR)) return false;
  if (typeof table.closest === 'function' && table.closest('[data-dsh-interactive-charts]')) {
    table.setAttribute(ENHANCED_ATTR, 'skip');
    return false;
  }

  const grid = extractTableGrid(table);
  if (!grid) {
    table.setAttribute(ENHANCED_ATTR, 'skip');
    return false;
  }

  const spec = parseTableGridToChartSpec(grid.headers, grid.rows, { minRows: 2 });
  if (!spec) {
    table.setAttribute(ENHANCED_ATTR, 'skip');
    return false;
  }

  const parent = table.parentNode;
  if (!parent || typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return false;
  }

  table.setAttribute(ENHANCED_ATTR, 'true');
  injectGlobalStyles();

  const bar = document.createElement('div');
  bar.setAttribute('data-dsh-interactive-charts', 'table-convert-bar');
  bar.style.display = 'flex';
  bar.style.justifyContent = 'flex-end';
  bar.style.marginBottom = '6px';

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.setAttribute('data-dsh-interactive-charts', 'convert-table-btn');
  toggleBtn.textContent = '转为交互图表';
  styleButton(toggleBtn, getCurrentChartTheme(), false);
  bar.appendChild(toggleBtn);

  let activePanel: { element: HTMLElement; dispose: () => void } | null = null;

  const closePanel = () => {
    if (!activePanel) return;
    activePanel.dispose();
    activePanel.element.remove();
    activePanel = null;
    toggleBtn.textContent = '转为交互图表';
    styleButton(toggleBtn, getCurrentChartTheme(), false);
  };

  toggleBtn.addEventListener('click', () => {
    if (activePanel) {
      closePanel();
      return;
    }
    activePanel = createInteractiveTablePanel(spec, closePanel);
    parent.insertBefore(activePanel.element, table);
    toggleBtn.textContent = '收起交互图表';
    styleButton(toggleBtn, getCurrentChartTheme(), true);
  });

  parent.insertBefore(bar, table);
  return true;
}

/**
 * 监听页面中渲染出的 Markdown 表格，自动为可可视化的数值表格提供一键转交互图表能力。
 * 在无完整 DOM 环境下安全空操作；返回清理函数。
 */
export function attachMarkdownTableEnhancer(root?: Element | null): () => void {
  if (typeof document === 'undefined') return () => {};
  const target = root ?? document.body;
  if (!target || typeof target.querySelectorAll !== 'function') return () => {};

  const scan = (container: Element) => {
    if (container.tagName?.toLowerCase() === 'table') {
      enhanceMarkdownTable(container);
    }
    if (typeof container.querySelectorAll === 'function') {
      for (const table of Array.from(container.querySelectorAll('table'))) {
        enhanceMarkdownTable(table);
      }
    }
  };

  scan(target);

  if (typeof MutationObserver === 'undefined') return () => {};
  let observer: MutationObserver | null = null;
  try {
    observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of Array.from(mutation.addedNodes)) {
          if (node && typeof (node as Element).querySelectorAll === 'function') {
            scan(node as Element);
          }
        }
      }
    });
    observer.observe(target, { childList: true, subtree: true });
  } catch {
    observer = null;
  }

  return () => {
    observer?.disconnect();
  };
}
