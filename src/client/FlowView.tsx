import { useMemo, type CSSProperties } from 'react';
import {
  getFlowVisualTokens,
  layoutFlowSpec,
  type ChartTheme,
  type FlowDirection,
  type FlowNode,
  type FlowSpec,
  type FlowStep,
} from '../schema/index.js';

export interface FlowViewProps {
  spec: FlowSpec;
  theme: ChartTheme;
  direction: FlowDirection;
  selectedNodeId: string | null;
  activeStep: FlowStep | null;
  onSelectNode: (nodeId: string) => void;
}

function truncateLabel(text: string, maxChars: number): string {
  return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;
}

export function FlowView({
  spec,
  theme,
  direction,
  selectedNodeId,
  activeStep,
  onSelectNode,
}: FlowViewProps) {
  const layout = useMemo(() => layoutFlowSpec(spec, direction), [spec, direction]);
  const tokens = useMemo(() => getFlowVisualTokens(theme), [theme]);

  const highlightedNodes = useMemo(() => {
    const set = new Set<string>();
    if (activeStep) {
      for (const nid of activeStep.nodes) set.add(nid);
    } else if (selectedNodeId) {
      set.add(selectedNodeId);
    }
    return set;
  }, [activeStep, selectedNodeId]);

  const highlightedEdges = useMemo(() => {
    const set = new Set<string>();
    if (activeStep) {
      if (activeStep.edges && activeStep.edges.length > 0) {
        for (const eid of activeStep.edges) set.add(eid);
      } else {
        for (const item of layout.edges) {
          if (highlightedNodes.has(item.edge.from) && highlightedNodes.has(item.edge.to)) {
            set.add(item.key);
          }
        }
      }
    } else if (selectedNodeId) {
      for (const item of layout.edges) {
        if (item.edge.from === selectedNodeId || item.edge.to === selectedNodeId) {
          set.add(item.key);
        }
      }
    }
    return set;
  }, [activeStep, selectedNodeId, layout.edges, highlightedNodes]);

  const hasFocus = highlightedNodes.size > 0;
  const markerNormalId = `dsh-flow-arrow-${theme}-normal`;
  const markerActiveId = `dsh-flow-arrow-${theme}-active`;

  const containerStyle: CSSProperties = {
    width: '100%',
    overflowX: 'auto',
    padding: '4px 0',
  };

  return (
    <div data-dsh-interactive-flow="canvas" style={containerStyle}>
      <svg
        role="img"
        aria-label={spec.title ?? 'Interactive concept flowchart'}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        style={{
          display: 'block',
          width: '100%',
          minWidth: `${Math.min(layout.width, 520)}px`,
          maxHeight: '460px',
          height: 'auto',
          margin: '0 auto',
          fontFamily:
            "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'PingFang SC', 'Microsoft YaHei', sans-serif",
        }}
      >
        <defs>
          <marker
            id={markerNormalId}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill={tokens.edgeStroke} />
          </marker>
          <marker
            id={markerActiveId}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill={tokens.edgeActive} />
          </marker>
        </defs>

        <g data-dsh-interactive-flow="edges">
          {layout.edges.map((item) => {
            const isHighlighted = highlightedEdges.has(item.key);
            const opacity = hasFocus && !isHighlighted ? 0.25 : 1;
            const stroke = isHighlighted ? tokens.edgeActive : tokens.edgeStroke;
            const labelText = item.edge.label ? truncateLabel(item.edge.label, 14) : '';
            const pillW = Math.max(32, labelText.length * 8 + 12);

            return (
              <g key={item.key} style={{ opacity, transition: 'opacity 160ms ease' }}>
                <path
                  d={item.path}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={isHighlighted ? 2.4 : 1.7}
                  strokeDasharray={item.isBackEdge ? '5 4' : undefined}
                  markerEnd={`url(#${isHighlighted ? markerActiveId : markerNormalId})`}
                />
                {labelText ? (
                  <g>
                    <rect
                      x={item.labelX - pillW / 2}
                      y={item.labelY - 10}
                      width={pillW}
                      height={18}
                      rx={9}
                      fill={tokens.edgeLabelBg}
                      stroke={isHighlighted ? tokens.edgeActive : tokens.nodeBorder}
                      strokeWidth={isHighlighted ? 1.2 : 0.8}
                    />
                    <text
                      x={item.labelX}
                      y={item.labelY + 3}
                      textAnchor="middle"
                      fontSize={10.5}
                      fill={isHighlighted ? tokens.textPrimary : tokens.textSecondary}
                    >
                      {labelText}
                    </text>
                  </g>
                ) : null}
              </g>
            );
          })}
        </g>

        <g data-dsh-interactive-flow="nodes">
          {layout.nodes.map((item) => {
            const node: FlowNode = item.node;
            const style = tokens.kindAccent[node.kind];
            const isHighlighted = highlightedNodes.has(node.id);
            const opacity = hasFocus && !isHighlighted ? 0.32 : 1;
            const rx = node.kind === 'start' || node.kind === 'end' ? 24 : 10;
            const cx = item.x + item.width / 2;
            const label = truncateLabel(node.label, 18);
            const summary = node.summary ? truncateLabel(node.summary, 22) : '';
            const labelY = summary ? item.y + 27 : item.y + 37;

            return (
              <g
                key={node.id}
                role="button"
                tabIndex={0}
                aria-label={node.label}
                aria-pressed={isHighlighted}
                data-dsh-interactive-flow={`node-${node.id}`}
                data-highlighted={isHighlighted ? 'true' : 'false'}
                style={{ cursor: 'pointer', opacity, transition: 'opacity 160ms ease' }}
                onClick={() => onSelectNode(node.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelectNode(node.id);
                  }
                }}
              >
                {isHighlighted ? (
                  <rect
                    x={item.x - 4}
                    y={item.y - 4}
                    width={item.width + 8}
                    height={item.height + 8}
                    rx={rx + 3}
                    fill="none"
                    stroke={style.accent}
                    strokeWidth={2}
                    strokeOpacity={0.45}
                  />
                ) : null}
                <rect
                  x={item.x}
                  y={item.y}
                  width={item.width}
                  height={item.height}
                  rx={rx}
                  fill={tokens.nodeFill}
                  stroke={style.accent}
                  strokeWidth={isHighlighted ? 2.4 : 1.6}
                />
                <rect
                  x={item.x}
                  y={item.y}
                  width={item.width}
                  height={item.height}
                  rx={rx}
                  fill={style.softBg}
                />
                <text
                  x={cx}
                  y={labelY}
                  textAnchor="middle"
                  fontSize={13}
                  fontWeight={600}
                  fill={tokens.textPrimary}
                >
                  {label}
                </text>
                {summary ? (
                  <text
                    x={cx}
                    y={item.y + 46}
                    textAnchor="middle"
                    fontSize={11}
                    fill={tokens.textSecondary}
                  >
                    {summary}
                  </text>
                ) : null}
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
}
