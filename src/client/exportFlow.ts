import {
  renderFlowToSvgString,
  type ChartTheme,
  type FlowDirection,
  type FlowSpec,
} from '../schema/index.js';
import { sanitizeExportFilename } from './exportChart.js';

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

export function exportFlowAsSvg(
  spec: FlowSpec,
  options: { theme: ChartTheme; direction?: FlowDirection }
): boolean {
  if (
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return false;
  }
  try {
    const svg = renderFlowToSvgString(spec, {
      theme: options.theme,
      direction: options.direction,
      includeTitle: Boolean(spec.title || spec.subtitle),
    });
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    try {
      triggerDownload(objectUrl, sanitizeExportFilename(spec.title ?? 'flowchart', 'svg'));
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
    return true;
  } catch {
    return false;
  }
}

export function exportFlowAsPng(
  spec: FlowSpec,
  options: { theme: ChartTheme; direction?: FlowDirection }
): boolean {
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return false;
  }
  try {
    const svg = renderFlowToSvgString(spec, {
      theme: options.theme,
      direction: options.direction,
      includeTitle: Boolean(spec.title || spec.subtitle),
    });
    const widthMatch = svg.match(/width="(\d+(?:\.\d+)?)"/);
    const heightMatch = svg.match(/height="(\d+(?:\.\d+)?)"/);
    const width = Math.max(320, Number(widthMatch?.[1] ?? 720));
    const height = Math.max(200, Number(heightMatch?.[1] ?? 360));

    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = 2;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.scale(scale, scale);
          ctx.drawImage(img, 0, 0, width, height);
          const pngUrl = canvas.toDataURL('image/png');
          triggerDownload(pngUrl, sanitizeExportFilename(spec.title ?? 'flowchart', 'png'));
        }
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
    };
    img.src = objectUrl;
    return true;
  } catch {
    return false;
  }
}
