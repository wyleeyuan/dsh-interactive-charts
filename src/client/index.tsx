import type { ComponentType } from 'react';
import { ChartFenceCard, type FenceLayerProps } from './ChartFenceCard.js';

export const FENCE_SLOT_NAME = 'conversation.chat.markdown.fence';
export const CHART_FENCE_KEYS = ['chart', 'interactive-chart'] as const;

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
}

export const name = 'dsh-interactive-charts-client';
export const inject = ['slots'] as const;

export function apply(ctx: ClientPluginContext): void {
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
}
