import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import {
  buildFlowWalkthrough,
  getFlowVisualTokens,
  parseFlowSpec,
  type ChartTheme,
  type FlowDirection,
  type FlowSpec,
} from '../schema/index.js';
import type { FenceLayerProps } from './ChartFenceCard.js';
import { ChartFullscreenModal } from './ChartFullscreenModal.js';
import { exportFlowAsPng, exportFlowAsSvg } from './exportFlow.js';
import { FlowView } from './FlowView.js';
import { injectGlobalStyles } from './styles.js';
import { useChartTheme } from './useChartTheme.js';

type FlowViewMode = 'diagram' | 'source';

function getFlowCardPalette(theme: ChartTheme) {
  return theme === 'dark'
    ? {
        border: 'var(--dsw-alias-border-l3, rgba(241, 245, 249, 0.16))',
        controlBorder: 'var(--dsw-alias-border-l4, rgba(241, 245, 249, 0.2))',
        surface: 'var(--dsw-alias-bg-secondary, rgba(17, 24, 39, 0.45))',
        panelBg: 'var(--dsw-alias-bg-tertiary, rgba(31, 41, 55, 0.65))',
        activeBg: 'var(--dsw-alias-bg-subtle, rgba(241, 245, 249, 0.14))',
        text: 'var(--dsw-alias-text-primary, #F3F4F6)',
      }
    : {
        border: 'var(--dsw-alias-border-l3, rgba(15, 23, 42, 0.14))',
        controlBorder: 'var(--dsw-alias-border-l4, rgba(15, 23, 42, 0.16))',
        surface: 'var(--dsw-alias-bg-secondary, rgba(255, 255, 255, 0.72))',
        panelBg: 'var(--dsw-alias-bg-tertiary, rgba(248, 250, 252, 0.92))',
        activeBg: 'var(--dsw-alias-bg-subtle, rgba(15, 23, 42, 0.08))',
        text: 'var(--dsw-alias-text-primary, #111827)',
      };
}

function makeCardStyle(theme: ChartTheme): CSSProperties {
  const palette = getFlowCardPalette(theme);
  return {
    border: `1px solid ${palette.border}`,
    background: palette.surface,
    color: palette.text,
    borderRadius: '12px',
    padding: '16px',
  };
}

function makeSegmentedGroupStyle(theme: ChartTheme): CSSProperties {
  const palette = getFlowCardPalette(theme);
  return {
    display: 'inline-flex',
    alignItems: 'center',
    border: `1px solid ${palette.controlBorder}`,
    borderRadius: '8px',
    padding: '2px',
    gap: '2px',
  };
}

function makeToolButtonStyle(theme: ChartTheme, active = false): CSSProperties {
  const palette = getFlowCardPalette(theme);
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

function makeActionButtonStyle(theme: ChartTheme, active = false, disabled = false): CSSProperties {
  const palette = getFlowCardPalette(theme);
  return {
    border: `1px solid ${palette.controlBorder}`,
    borderRadius: '8px',
    padding: '4px 9px',
    fontSize: '12px',
    lineHeight: 1.4,
    background: active ? palette.activeBg : 'transparent',
    color: 'inherit',
    fontWeight: active ? 600 : 400,
    opacity: disabled ? 0.45 : 1,
    cursor: disabled ? 'not-allowed' : 'pointer',
  };
}

const skeletonBlockStyle: CSSProperties = {
  background: 'var(--dsw-alias-bg-skeleton, rgba(128, 128, 128, 0.18))',
  animation: 'dsh-interactive-charts-pulse 1.4s ease-in-out infinite',
};

function FlowSkeleton() {
  return (
    <div aria-hidden="true" style={{ padding: '6px 0' }}>
      <div style={{ height: 16, width: '34%', marginBottom: 18, borderRadius: 4, ...skeletonBlockStyle }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '16px 0' }}>
        {[0, 1, 2].map((index) => (
          <div key={index} style={{ display: 'flex', alignItems: 'center', flex: 1, gap: 14 }}>
            <div
              style={{
                flex: 1,
                height: 54,
                borderRadius: 10,
                ...skeletonBlockStyle,
                animationDelay: `${index * 140}ms`,
              }}
            />
            {index < 2 ? (
              <div style={{ width: 24, height: 3, borderRadius: 2, ...skeletonBlockStyle }} />
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function resolveFlowSpec(code: string): FlowSpec | null {
  const parsed = parseFlowSpec(code);
  return parsed.ok ? parsed.spec : null;
}

export function FlowFenceCard({ code, streaming, children }: FenceLayerProps): ReactNode {
  const [viewMode, setViewMode] = useState<FlowViewMode>('diagram');
  const [directionOverride, setDirectionOverride] = useState<FlowDirection | undefined>(undefined);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [stepIndex, setStepIndex] = useState<number | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const theme = useChartTheme();

  useEffect(() => injectGlobalStyles(), []);
  useEffect(() => {
    setDirectionOverride(undefined);
    setSelectedNodeId(null);
    setStepIndex(null);
  }, [code]);

  const spec = useMemo(() => (streaming ? null : resolveFlowSpec(code)), [code, streaming]);
  const walkthrough = useMemo(() => (spec ? buildFlowWalkthrough(spec) : []), [spec]);
  const cardStyle = makeCardStyle(theme);

  if (streaming) {
    return (
      <div
        data-dsh-interactive-charts="streaming"
        data-dsh-interactive-flow="streaming"
        data-theme={theme}
        style={{ ...cardStyle, fontSize: '13px' }}
      >
        <FlowSkeleton />
        <div style={{ opacity: 0.72 }}>正在生成交互流程图…</div>
      </div>
    );
  }

  if (!spec) {
    return children ?? null;
  }

  const activeDirection: FlowDirection = directionOverride ?? spec.direction;
  const activeStep = stepIndex !== null ? walkthrough[stepIndex] ?? null : null;
  const selectedNode =
    selectedNodeId !== null ? spec.nodes.find((n) => n.id === selectedNodeId) ?? null : null;
  const palette = getFlowCardPalette(theme);
  const visualTokens = getFlowVisualTokens(theme);

  const handleSelectNode = (nodeId: string) => {
    setStepIndex(null);
    setSelectedNodeId((prev) => (prev === nodeId ? null : nodeId));
  };

  const handleToggleWalkthrough = () => {
    setViewMode('diagram');
    setSelectedNodeId(null);
    setStepIndex((prev) => (prev === null ? 0 : null));
  };

  const handlePrevStep = () => {
    setSelectedNodeId(null);
    setStepIndex((prev) => {
      if (prev === null) return 0;
      return Math.max(0, prev - 1);
    });
  };

  const handleNextStep = () => {
    setSelectedNodeId(null);
    setStepIndex((prev) => {
      if (prev === null) return 0;
      return Math.min(walkthrough.length - 1, prev + 1);
    });
  };

  const renderToolbar = (inFullscreen: boolean) => (
    <div
      data-dsh-interactive-charts="toolbar"
      style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}
    >
      <div role="group" aria-label="切换布局方向" style={makeSegmentedGroupStyle(theme)}>
        <button
          type="button"
          data-dsh-interactive-flow="dir-LR"
          aria-pressed={viewMode === 'diagram' && activeDirection === 'LR'}
          style={makeToolButtonStyle(theme, viewMode === 'diagram' && activeDirection === 'LR')}
          onClick={() => {
            setDirectionOverride('LR');
            setViewMode('diagram');
          }}
        >
          横向
        </button>
        <button
          type="button"
          data-dsh-interactive-flow="dir-TB"
          aria-pressed={viewMode === 'diagram' && activeDirection === 'TB'}
          style={makeToolButtonStyle(theme, viewMode === 'diagram' && activeDirection === 'TB')}
          onClick={() => {
            setDirectionOverride('TB');
            setViewMode('diagram');
          }}
        >
          纵向
        </button>
      </div>

      <button
        type="button"
        data-dsh-interactive-flow="toggle-walkthrough"
        aria-pressed={stepIndex !== null}
        style={makeActionButtonStyle(theme, stepIndex !== null)}
        onClick={handleToggleWalkthrough}
      >
        {stepIndex !== null ? '退出讲解' : '逐步讲解'}
      </button>

      <button
        type="button"
        data-dsh-interactive-flow="toggle-source"
        aria-pressed={viewMode === 'source'}
        style={makeActionButtonStyle(theme, viewMode === 'source')}
        onClick={() => setViewMode((prev) => (prev === 'source' ? 'diagram' : 'source'))}
      >
        {viewMode === 'source' ? '流程图' : '源码'}
      </button>

      <button
        type="button"
        data-dsh-interactive-flow="export-png"
        title="导出高清 PNG"
        style={makeActionButtonStyle(theme)}
        onClick={() => exportFlowAsPng(spec, { theme, direction: activeDirection })}
      >
        PNG
      </button>

      <button
        type="button"
        data-dsh-interactive-flow="export-svg"
        title="导出矢量 SVG"
        style={makeActionButtonStyle(theme)}
        onClick={() => exportFlowAsSvg(spec, { theme, direction: activeDirection })}
      >
        SVG
      </button>

      <button
        type="button"
        data-dsh-interactive-charts={inFullscreen ? 'close-fullscreen' : 'open-fullscreen'}
        aria-pressed={inFullscreen}
        style={makeActionButtonStyle(theme)}
        onClick={() => setFullscreen((prev) => !prev)}
      >
        {inFullscreen ? '退出全屏' : '全屏'}
      </button>
    </div>
  );

  const renderInspectorBar = () => {
    const panelStyle: CSSProperties = {
      marginTop: '12px',
      padding: '10px 12px',
      borderRadius: '10px',
      border: `1px solid ${palette.border}`,
      background: palette.panelBg,
      fontSize: '12.5px',
      lineHeight: 1.55,
    };

    if (activeStep && stepIndex !== null) {
      return (
        <div data-dsh-interactive-flow="walkthrough-bar" style={panelStyle}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px',
              marginBottom: '6px',
            }}
          >
            <div style={{ fontWeight: 600 }}>
              步骤 {stepIndex + 1} / {walkthrough.length}：{activeStep.title}
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <button
                type="button"
                data-dsh-interactive-flow="step-prev"
                disabled={stepIndex <= 0}
                style={makeActionButtonStyle(theme, false, stepIndex <= 0)}
                onClick={handlePrevStep}
              >
                上一步
              </button>
              <button
                type="button"
                data-dsh-interactive-flow="step-next"
                disabled={stepIndex >= walkthrough.length - 1}
                style={makeActionButtonStyle(theme, false, stepIndex >= walkthrough.length - 1)}
                onClick={handleNextStep}
              >
                下一步
              </button>
              <button
                type="button"
                data-dsh-interactive-flow="step-reset"
                style={makeActionButtonStyle(theme)}
                onClick={() => setStepIndex(null)}
              >
                总览
              </button>
            </div>
          </div>
          <div style={{ opacity: 0.88 }}>{activeStep.description}</div>
        </div>
      );
    }

    if (selectedNode) {
      const kindInfo = visualTokens.kindAccent[selectedNode.kind];
      const nextNodes = spec.edges
        .filter((e) => e.from === selectedNode.id)
        .map((e) => spec.nodes.find((n) => n.id === e.to)?.label)
        .filter(Boolean);
      return (
        <div data-dsh-interactive-flow="node-detail" style={panelStyle}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              marginBottom: '4px',
            }}
          >
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 600 }}>
              <span
                style={{
                  fontSize: '11px',
                  padding: '1px 7px',
                  borderRadius: '999px',
                  border: `1px solid ${kindInfo.accent}`,
                  background: kindInfo.softBg,
                }}
              >
                {kindInfo.badge}
              </span>
              <span>{selectedNode.label}</span>
            </div>
            <button
              type="button"
              data-dsh-interactive-flow="clear-node"
              style={makeActionButtonStyle(theme)}
              onClick={() => setSelectedNodeId(null)}
            >
              取消选中
            </button>
          </div>
          <div style={{ opacity: 0.88 }}>
            {selectedNode.detail ?? selectedNode.summary ?? '点击「逐步讲解」可按流程顺序高亮每一步的完整说明。'}
          </div>
          {nextNodes.length > 0 ? (
            <div style={{ marginTop: '4px', fontSize: '12px', opacity: 0.72 }}>
              流向：{nextNodes.join(' / ')}
            </div>
          ) : null}
        </div>
      );
    }

    return (
      <div
        data-dsh-interactive-flow="hint-bar"
        style={{
          marginTop: '10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          fontSize: '12px',
          opacity: 0.72,
        }}
      >
        <span>点击任意节点查看概念详解，或点击「逐步讲解」按步骤高亮演示</span>
        <span>共 {spec.nodes.length} 个节点 · {walkthrough.length} 步讲解</span>
      </div>
    );
  };

  const renderBody = () => {
    if (viewMode === 'source') {
      return children ?? <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12px' }}>{code}</pre>;
    }
    return (
      <>
        <FlowView
          spec={spec}
          theme={theme}
          direction={activeDirection}
          selectedNodeId={selectedNodeId}
          activeStep={activeStep}
          onSelectNode={handleSelectNode}
        />
        {renderInspectorBar()}
      </>
    );
  };

  return (
    <div
      data-dsh-interactive-charts="ready"
      data-dsh-interactive-flow="ready"
      data-theme={theme}
      style={cardStyle}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
          marginBottom: '12px',
        }}
      >
        <div style={{ minWidth: 0 }}>
          {spec.title ? <div style={{ fontWeight: 600, fontSize: '14px' }}>{spec.title}</div> : null}
          {spec.subtitle ? <div style={{ fontSize: '12px', opacity: 0.72 }}>{spec.subtitle}</div> : null}
        </div>
        {renderToolbar(false)}
      </div>

      {renderBody()}

      <ChartFullscreenModal
        open={fullscreen}
        theme={theme}
        title={spec.title}
        subtitle={spec.subtitle}
        toolbar={renderToolbar(true)}
        onClose={() => setFullscreen(false)}
      >
        {renderBody()}
      </ChartFullscreenModal>
    </div>
  );
}
