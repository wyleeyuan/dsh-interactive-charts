import { useSyncExternalStore } from 'react';
import type { ChartTheme } from '../schema/index.js';

/**
 * dsh 宿主主题服务的最小结构(仅本插件用到的部分)。
 *
 * 契约来源:`@deepseek-ai/dsh-client-ui-theme` 在 `apply` 中 `ctx.provide("theme", theme)`,
 * 快照由 `getTheme()` 返回;`active.colorScheme` 已把 `system` 偏好解析为最终生效值,
 * 变化通过 `ctx.on("theme/change", listener)` 发布。
 */
export interface ThemeSnapshot {
  readonly active: { readonly colorScheme: string };
}

export interface ThemeService {
  getTheme(): ThemeSnapshot;
}

/** dsh 在深色模式下给 `<body>` 加的标记(宿主启动脚本在首帧前设置)。 */
export const DARK_THEME_ATTRIBUTE = 'data-ds-dark-theme';

/**
 * 解析当前生效的图表主题。优先级:宿主主题服务 → `<body>` 标记 → 浅色。
 * 纯函数,不依赖 React,便于单测。
 */
export function resolveChartTheme(themeService?: ThemeService): ChartTheme {
  if (themeService && typeof themeService.getTheme === 'function') {
    try {
      return themeService.getTheme()?.active?.colorScheme === 'dark' ? 'dark' : 'light';
    } catch {
      // 主题服务异常时继续走 DOM 兜底
    }
  }
  if (typeof document !== 'undefined' && document.body?.hasAttribute?.(DARK_THEME_ATTRIBUTE)) {
    return 'dark';
  }
  return 'light';
}

function noopSubscribe(): () => void {
  return () => {};
}

/**
 * 当前宿主主题服务与订阅函数。
 *
 * 槽位组件由宿主直接实例化,拿不到插件 `ctx`,所以由入口在 `apply(ctx)` 中注入一次。
 * 未注入时 `resolveChartTheme` 走 DOM 兜底,`noopSubscribe` 使读取退化为一次性。
 */
let currentThemeService: ThemeService | undefined;
let currentSubscribe: (onStoreChange: () => void) => () => void = noopSubscribe;

export function configureChartTheme(service: ThemeService | undefined, subscribe?: (onStoreChange: () => void) => () => void): void {
  currentThemeService = service;
  if (subscribe) currentSubscribe = subscribe;
}

/** 订阅宿主主题,返回当前生效的 `'light' | 'dark'`;未注入服务时不会触发重渲染。 */
export function useChartTheme(): ChartTheme {
  return useSyncExternalStore(
    (onStoreChange) => currentSubscribe(onStoreChange),
    () => resolveChartTheme(currentThemeService),
    () => 'light'
  );
}
