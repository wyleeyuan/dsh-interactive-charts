export type ChartTheme = 'light' | 'dark';

export const CHART_THEMES = ['light', 'dark'] as const;

export interface ChartThemeTokens {
  readonly theme: ChartTheme;
  readonly palette: readonly string[];
  readonly backgroundColor: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly axisLine: string;
  readonly splitLine: string;
  readonly tooltipBg: string;
  readonly tooltipBorder: string;
  readonly tooltipText: string;
  readonly pieBorder: string;
}

const LIGHT_TOKENS: ChartThemeTokens = {
  theme: 'light',
  palette: [
    '#2563EB', // blue
    '#10B981', // emerald
    '#F59E0B', // amber
    '#EF4444', // rose-red
    '#8B5CF6', // violet
    '#06B6D4', // cyan
    '#EC4899', // pink
    '#64748B', // slate
  ],
  backgroundColor: 'transparent',
  textPrimary: '#111827',
  textSecondary: '#6B7280',
  axisLine: '#E5E7EB',
  splitLine: '#F3F4F6',
  tooltipBg: '#FFFFFF',
  tooltipBorder: '#E5E7EB',
  tooltipText: '#111827',
  pieBorder: '#FFFFFF',
};

const DARK_TOKENS: ChartThemeTokens = {
  theme: 'dark',
  palette: [
    '#60A5FA', // blue
    '#34D399', // emerald
    '#FBBF24', // amber
    '#F87171', // rose-red
    '#A78BFA', // violet
    '#22D3EE', // cyan
    '#F472B6', // pink
    '#94A3B8', // slate
  ],
  backgroundColor: 'transparent',
  textPrimary: '#F3F4F6',
  textSecondary: '#9CA3AF',
  axisLine: '#374151',
  splitLine: '#1F2937',
  tooltipBg: '#1F2937',
  tooltipBorder: '#374151',
  tooltipText: '#F9FAFB',
  pieBorder: '#111827',
};

export function getChartThemeTokens(theme: ChartTheme = 'light'): ChartThemeTokens {
  return theme === 'dark' ? DARK_TOKENS : LIGHT_TOKENS;
}
