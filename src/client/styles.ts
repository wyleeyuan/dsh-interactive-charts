/**
 * 注入插件需要的极少量全局样式。
 *
 * 仓库约定卡片样式全部内联,但 CSS 动画(`@keyframes`)与伪类(`:hover` / `:focus-visible`)
 * 无法通过内联 style 表达,因此这里注入一张一次性 `<style>`。幂等:重复调用不会重复插入。
 */
const STYLE_ID = 'dsh-interactive-charts-styles';

const CSS = `
@keyframes dsh-interactive-charts-pulse {
  0% { opacity: 1; }
  50% { opacity: 0.45; }
  100% { opacity: 1; }
}

[data-dsh-interactive-charts="ready"] button,
[data-dsh-interactive-charts="fullscreen-modal"] button,
[data-dsh-interactive-charts="table-convert-bar"] button,
[data-dsh-interactive-charts="table-chart-panel"] button {
  transition: background-color 120ms ease, border-color 120ms ease, opacity 120ms ease;
}

[data-dsh-interactive-charts="ready"] button:hover,
[data-dsh-interactive-charts="fullscreen-modal"] button:hover,
[data-dsh-interactive-charts="table-convert-bar"] button:hover,
[data-dsh-interactive-charts="table-chart-panel"] button:hover {
  opacity: 0.88;
}

[data-dsh-interactive-charts="ready"] button:focus-visible,
[data-dsh-interactive-charts="fullscreen-modal"] button:focus-visible,
[data-dsh-interactive-charts="table-convert-bar"] button:focus-visible,
[data-dsh-interactive-charts="table-chart-panel"] button:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary, #2563EB);
  outline-offset: 1px;
}

@media (prefers-reduced-motion: reduce) {
  [data-dsh-interactive-charts="streaming"] * {
    animation: none !important;
  }
}
`;

let injected = false;

export function injectGlobalStyles(): void {
  if (injected || typeof document === 'undefined') return;
  if (document.getElementById(STYLE_ID)) {
    injected = true;
    return;
  }
  const element = document.createElement('style');
  element.id = STYLE_ID;
  element.textContent = CSS;
  document.head.appendChild(element);
  injected = true;
}
