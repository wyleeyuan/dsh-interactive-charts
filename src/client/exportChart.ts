import * as echarts from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import type { EChartsType } from 'echarts/core';
import { compileChartSpec } from '../schema/index.js';
import type { ChartSpec, ChartTheme, ChartType } from '../schema/index.js';

// 按需注册 SVGRenderer，仅在离屏导出 SVG 时使用，不影响主画布的 CanvasRenderer。
echarts.use([SVGRenderer]);

export function sanitizeExportFilename(title: string | undefined, ext: 'png' | 'svg'): string {
  const base = (title ?? '')
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return `${base || 'chart'}.${ext}`;
}

/**
 * 离屏生成当前图表的纯矢量 SVG 字符串（不依赖 DOM，可在浏览器与单测中直接调用）。
 */
export function renderChartToSvgString(
  spec: ChartSpec,
  options: {
    theme: ChartTheme;
    typeOverride?: ChartType;
    width?: number;
    height?: number;
  }
): string {
  const width = Math.max(320, Math.round(options.width ?? 720));
  const height = Math.max(240, Math.round(options.height ?? 400));
  const chart = echarts.init(null, undefined, {
    renderer: 'svg',
    ssr: true,
    width,
    height,
  });
  try {
    const compiled = compileChartSpec(spec, {
      theme: options.theme,
      typeOverride: options.typeOverride,
      includeTitle: Boolean(spec.title || spec.subtitle),
    });
    chart.setOption({ ...compiled, animation: false }, { notMerge: true });
    return chart.renderToSVGString();
  } finally {
    chart.dispose();
  }
}

function triggerDownload(href: string, filename: string): void {
  if (typeof document === 'undefined') return;
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function exportChartAsPng(
  chart: EChartsType | null,
  spec: ChartSpec,
  theme: ChartTheme
): boolean {
  if (!chart) return false;
  try {
    const dataUrl = chart.getDataURL({
      type: 'png',
      pixelRatio: 2,
      backgroundColor: theme === 'dark' ? '#111827' : '#FFFFFF',
    });
    triggerDownload(dataUrl, sanitizeExportFilename(spec.title, 'png'));
    return true;
  } catch {
    return false;
  }
}

export function exportChartAsSvg(
  spec: ChartSpec,
  options: {
    theme: ChartTheme;
    typeOverride?: ChartType;
    width?: number;
    height?: number;
  }
): boolean {
  if (typeof Blob === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return false;
  }
  try {
    const svg = renderChartToSvgString(spec, options);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    try {
      triggerDownload(objectUrl, sanitizeExportFilename(spec.title, 'svg'));
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
    return true;
  } catch {
    return false;
  }
}
