import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { EChartsType } from 'echarts/core';
import {
  CHART_TYPES,
  parseChartSpec,
  parseMarkdownTableToChartSpec,
  type ChartSpec,
  type ChartTheme,
  type ChartType,
} from '../schema/index.js';
import { ChartDataTable } from './ChartDataTable.js';
import { ChartFullscreenModal } from './ChartFullscreenModal.js';
import { ChartView } from './ChartView.js';
import { exportChartAsPng, exportChartAsSvg } from './exportChart.js';
import { injectGlobalStyles } from './styles.js';
import { useChartTheme } from './useChartTheme.js';

export interface FenceLayerProps {
  lang: string;
  code: string;
  streaming: boolean;
  children?: ReactNode;
}

type ViewMode = 'chart' | 'table' | 'source';

/** 图表区高度:折线/柱状需要足够的纵向空间,饼图在此高度下也不拥挤。 */
const CHART_HEIGHT = 320;

const CHART_TYPE_LABELS: Record<ChartType, string> = {
  bar: '柱状',
  line: '折线',
  area: '面积',
  pie: '饼图',
};

function getCardPalette(theme: ChartTheme) {
  return theme === 'dark'
    ? {
        border: 'var(--dsw-alias-border-l3, rgba(241, 245, 249, 0.16))',
        controlBorder: 'var(--dsw-alias-border-l4, rgba(241, 245, 249, 0.2))',
        surface: 'var(--dsw-alias-bg-secondary, rgba(17, 24, 39, 0.45))',
        activeBg: 'var(--dsw-alias-bg-subtle, rgba(241, 245, 249, 0.14))',
        text: 'var(--dsw-alias-text-primary, #F3F4F6)',
      }
    : {
        border: 'var(--dsw-alias-border-l3, rgba(15, 23, 42, 0.14))',
        controlBorder: 'var(--dsw-alias-border-l4, rgba(15, 23, 42, 0.16))',
        surface: 'var(--dsw-alias-bg-secondary, rgba(255, 255, 255, 0.72))',
        activeBg: 'var(--dsw-alias-bg-subtle, rgba(15, 23, 42, 0.08))',
        text: 'var(--dsw-alias-text-primary, #111827)',
      };
}

/**
 * 围栏层的根元素不设外边距:宿主的围栏块盒已经负责它与相邻块的间距,
 * 层再加 margin 会造成双重间距(dsh `dsh-client-ui-chat` README「fence layer」约定)。
 */
function makeCardStyle(theme: ChartTheme): CSSProperties {
  const palette = getCardPalette(theme);
  return {
    border: `1px solid ${palette.border}`,
    background: palette.surface,
    color: palette.text,
    borderRadius: '12px',
    padding: '16px',
  };
}

const headerStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: '10px',
  marginBottom: '12px',
};

const toolbarStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: '6px',
};

function makeSegmentedGroupStyle(theme: ChartTheme): CSSProperties {
  const palette = getCardPalette(theme);
  return {
    display: 'inline-flex',
    alignItems: 'center',
    border: `1px solid ${palette.controlBorder}`,
    borderRadius: '8px',
    padding: '2px',
    gap: '2px',
  };
}

function toolButtonStyle(theme: ChartTheme, active = false): CSSProperties {
  const palette = getCardPalette(theme);
  return {
    border: active ? `1px solid ${palette.controlBorder}` : '1px solid transparent',
    borderRadius: '6px',
    padding: '3px 8px',
    fontSize: '12px',
    lineHeight: 1.4,
    background: active ? palette.activeBg : 'transparent',
    color: 'inherit',
    fontWeight: active ? 600 : 400,
    cursor: 'pointer',
  };
}

function makeActionButtonStyle(theme: ChartTheme, active = false): CSSProperties {
  const palette = getCardPalette(theme);
  return {
    border: `1px solid ${palette.controlBorder}`,
    borderRadius: '8px',
    padding: '4px 9px',
    fontSize: '12px',
    lineHeight: 1.4,
    background: active ? palette.activeBg : 'transparent',
    color: 'inherit',
    fontWeight: active ? 600 : 400,
    cursor: 'pointer',
  };
}

/** 流式阶段的骨架占位;纯 CSS 动画,不依赖主题服务(此时还未解析出任何内容)。 */
function ChartSkeleton() {
  return (
    <div aria-hidden="true" style={{ padding: '4px 0' }}>
      <div style={{ height: 16, width: '38%', marginBottom: 16, ...skeletonBlockStyle }} />
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 180 }}>
        {[38, 62, 50, 84, 70, 56].map((height, index) => (
          <div
            key={index}
            style={{
              flex: 1,
              height: `${height}%`,
              borderRadius: 6,
              ...skeletonBlockStyle,
              // 交错延迟,形成扫过效果
              animationDelay: `${index * 120}ms`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

const skeletonBlockStyle: CSSProperties = {
  background: 'var(--dsw-alias-bg-skeleton, rgba(128, 128, 128, 0.18))',
  animation: 'dsh-interactive-charts-pulse 1.4s ease-in-out infinite',
};

function resolveFenceSpec(code: string): ChartSpec | null {
  const parsed = parseChartSpec(code);
  if (parsed.ok) return parsed.spec;
  if (parsed.error.stage === 'json') {
    return parseMarkdownTableToChartSpec(code);
  }
  return null;
}

export function ChartFenceCard({ code, streaming, children }: FenceLayerProps): ReactNode {
  const [viewMode, setViewMode] = useState<ViewMode>('chart');
  const [typeOverride, setTypeOverride] = useState<ChartType | undefined>(undefined);
  const [fullscreen, setFullscreen] = useState(false);
  const chartInstanceRef = useRef<EChartsType | null>(null);
  const theme = useChartTheme();

  // 骨架屏动画与按钮聚焦样式依赖全局 <style>,挂载后注入一次(幂等;放在 effect 里避免渲染期副作用)。
  useEffect(() => injectGlobalStyles(), []);
  // 围栏源码变化时重置本地类型覆盖，避免新图表沿用旧图的覆盖类型。
  useEffect(() => {
    setTypeOverride(undefined);
  }, [code]);

  // 流式期间 code 不完整,不解析;闭合后再校验(优先 JSON ChartSpec,失败时尝试 Markdown 表格)。
  const spec = useMemo(() => (streaming ? null : resolveFenceSpec(code)), [code, streaming]);
  const cardStyle = makeCardStyle(theme);

  if (streaming) {
    return (
      <div data-dsh-interactive-charts="streaming" data-theme={theme} style={{ ...cardStyle, fontSize: '13px' }}>
        <ChartSkeleton />
        <div style={{ opacity: 0.72 }}>正在生成图表…</div>
      </div>
    );
  }

  // 解析失败:无损降级回默认代码块。
  if (!spec) {
    return children ?? null;
  }

  const activeType: ChartType = typeOverride ?? spec.type;
  const segmentedGroupStyle = makeSegmentedGroupStyle(theme);
  const actionButtonStyle = makeActionButtonStyle(theme, false);

  const renderToolbar = (inFullscreen: boolean) => (
    <div data-dsh-interactive-charts="toolbar" style={toolbarStyle}>
      <div role="group" aria-label="切换图表类型" style={segmentedGroupStyle}>
        {CHART_TYPES.map((chartType) => {
          const isActive = viewMode === 'chart' && activeType === chartType;
          return (
            <button
              key={chartType}
              type="button"
              data-dsh-interactive-charts={`type-${chartType}`}
              aria-pressed={isActive}
              style={toolButtonStyle(theme, isActive)}
              onClick={() => {
                setTypeOverride(chartType);
                setViewMode('chart');
              }}
            >
              {CHART_TYPE_LABELS[chartType]}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        data-dsh-interactive-charts="toggle-table"
        aria-pressed={viewMode === 'table'}
        style={makeActionButtonStyle(theme, viewMode === 'table')}
        onClick={() => setViewMode((prev) => (prev === 'table' ? 'chart' : 'table'))}
      >
        数据表
      </button>

      <button
        type="button"
        data-dsh-interactive-charts="toggle-source"
        aria-pressed={viewMode === 'source'}
        style={makeActionButtonStyle(theme, viewMode === 'source')}
        onClick={() => setViewMode((prev) => (prev === 'source' ? 'chart' : 'source'))}
      >
        {viewMode === 'source' ? '图表' : '源码'}
      </button>

      <button
        type="button"
        data-dsh-interactive-charts="export-png"
        title="导出高清 PNG"
        style={actionButtonStyle}
        onClick={() => exportChartAsPng(chartInstanceRef.current, spec, theme)}
      >
        PNG
      </button>

      <button
        type="button"
        data-dsh-interactive-charts="export-svg"
        title="导出矢量 SVG"
        style={actionButtonStyle}
        onClick={() => exportChartAsSvg(spec, { theme, typeOverride: activeType })}
      >
        SVG
      </button>

      <button
        type="button"
        data-dsh-interactive-charts={inFullscreen ? 'close-fullscreen' : 'open-fullscreen'}
        aria-pressed={inFullscreen}
        style={actionButtonStyle}
        onClick={() => setFullscreen((prev) => !prev)}
      >
        {inFullscreen ? '退出全屏' : '全屏'}
      </button>
    </div>
  );

  const renderBody = (height: number | string) => {
    if (viewMode === 'source') {
      return children ?? <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12px' }}>{code}</pre>;
    }
    if (viewMode === 'table') {
      return <ChartDataTable spec={spec} theme={theme} />;
    }
    return (
      <div style={{ height }}>
        <ChartView
          spec={spec}
          theme={theme}
          typeOverride={activeType}
          onChartReady={(instance) => {
            chartInstanceRef.current = instance;
          }}
        />
      </div>
    );
  };

  return (
    <div data-dsh-interactive-charts="ready" data-theme={theme} style={cardStyle}>
      <div style={headerStyle}>
        <div style={{ minWidth: 0 }}>
          {spec.title || spec.subtitle ? (
            <>
              {spec.title ? <div style={{ fontWeight: 600, fontSize: '14px' }}>{spec.title}</div> : null}
              {spec.subtitle ? (
                <div style={{ fontSize: '12px', opacity: 0.72 }}>{spec.subtitle}</div>
              ) : null}
            </>
          ) : null}
        </div>
        {renderToolbar(false)}
      </div>

      {renderBody(CHART_HEIGHT)}

      <ChartFullscreenModal
        open={fullscreen}
        theme={theme}
        title={spec.title}
        subtitle={spec.subtitle}
        toolbar={renderToolbar(true)}
        onClose={() => setFullscreen(false)}
      >
        {renderBody('min(64vh, 560px)')}
      </ChartFullscreenModal>
    </div>
  );
}
