import type { ComponentType } from 'react';
import { ChartFenceCard, type FenceLayerProps } from './ChartFenceCard.js';
import { FlowFenceCard } from './FlowFenceCard.js';
import { attachMarkdownTableEnhancer } from './tableEnhancer.js';
import { configureChartTheme, type ThemeService } from './useChartTheme.js';

export const FENCE_SLOT_NAME = 'conversation.chat.markdown.fence';
export const CHART_FENCE_KEYS = ['chart', 'interactive-chart'] as const;
export const FLOW_FENCE_KEYS = ['flow', 'interactive-flow'] as const;

interface SlotRegisterDescriptor {
  name: string;
  key: string;
  id: string;
}

interface SlotsService {
  inject(slotName: string, callback: () => () => void): void;
  register(descriptor: SlotRegisterDescriptor, component: ComponentType<FenceLayerProps>): () => void;
}

export interface ClientPluginContext {
  slots: SlotsService;
  theme?: ThemeService;
  on?: (event: string, listener: () => void) => () => void;
}

export const name = 'dsh-interactive-charts-client';
export const inject = ['slots', 'theme'] as const;

export function apply(ctx: ClientPluginContext): void {
  if (ctx.theme) {
    const subscribe =
      typeof ctx.on === 'function'
        ? (listener: () => void) => ctx.on!('theme/change', listener)
        : undefined;
    configureChartTheme(ctx.theme, subscribe);
  }

  for (const key of CHART_FENCE_KEYS) {
    ctx.slots.inject(FENCE_SLOT_NAME, () =>
      ctx.slots.register(
        {
          name: FENCE_SLOT_NAME,
          key,
          id: `dsh-interactive-charts/fence/${key}`,
        },
        ChartFenceCard
      )
    );
  }

  for (const key of FLOW_FENCE_KEYS) {
    ctx.slots.inject(FENCE_SLOT_NAME, () =>
      ctx.slots.register(
        {
          name: FENCE_SLOT_NAME,
          key,
          id: `dsh-interactive-charts/fence/${key}`,
        },
        FlowFenceCard
      )
    );
  }

  attachMarkdownTableEnhancer();
}
