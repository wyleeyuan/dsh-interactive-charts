/**
 * 注入插件需要的极少量全局样式。
 *
 * 仓库约定卡片样式全部内联,但 CSS 动画(`@keyframes`)无法通过内联 style 定义,
 * 因此这里注入一张一次性 `<style>`。幂等:重复调用不会重复插入。
 */
const STYLE_ID = 'dsh-interactive-charts-styles';

const CSS = `
@keyframes dsh-interactive-charts-pulse {
  0% { opacity: 1; }
  50% { opacity: 0.45; }
  100% { opacity: 1; }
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
