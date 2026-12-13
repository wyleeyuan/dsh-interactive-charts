import { edgeKey, type FlowDirection, type FlowEdge, type FlowNode, type FlowNodeKind, type FlowSpec } from './flow.js';
import { getChartThemeTokens, type ChartTheme } from './theme.js';

export interface PositionedFlowNode {
  node: FlowNode;
  layer: number;
  order: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PositionedFlowEdge {
  edge: FlowEdge;
  key: string;
  isBackEdge: boolean;
  path: string;
  labelX: number;
  labelY: number;
}

export interface FlowLayoutResult {
  direction: FlowDirection;
  width: number;
  height: number;
  nodes: PositionedFlowNode[];
  edges: PositionedFlowEdge[];
}

const NODE_WIDTH = 176;
const NODE_HEIGHT = 64;
const PADDING_X = 32;
const PADDING_Y = 32;
const LR_GAP_X = 86;
const LR_GAP_Y = 30;
const TB_GAP_X = 40;
const TB_GAP_Y = 64;

/**
 * 轻量拓扑分层排版:
 * 1. 基于入度执行 Kahn 拓扑排序,自动处理环路(将回边识别为 back-edge 绕行绘制);
 * 2. 同层节点按父节点平均序号(barycenter)排序以减少连线交叉;
 * 3. 输出可直接用于 SVG 渲染与离屏导出的精确坐标和贝塞尔连线路径。
 */
export function layoutFlowSpec(
  spec: FlowSpec,
  directionOverride?: FlowDirection
): FlowLayoutResult {
  const direction: FlowDirection = directionOverride ?? spec.direction;
  const nodeIndex = new Map<string, number>();
  spec.nodes.forEach((node, idx) => nodeIndex.set(node.id, idx));

  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const node of spec.nodes) {
    outgoing.set(node.id, []);
    incoming.set(node.id, []);
    inDegree.set(node.id, 0);
  }

  for (const edge of spec.edges) {
    outgoing.get(edge.from)?.push(edge.to);
    incoming.get(edge.to)?.push(edge.from);
    inDegree.set(edge.to, (inDegree.get(edge.to) ?? 0) + 1);
  }

  // Kahn 拓扑分层 + 环路兜底
  const layerMap = new Map<string, number>();
  const visited = new Set<string>();
  const queue: string[] = [];

  for (const node of spec.nodes) {
    if ((inDegree.get(node.id) ?? 0) === 0) {
      queue.push(node.id);
      layerMap.set(node.id, 0);
    }
  }

  // 若全图成环没有入度为 0 的节点,从第一个节点起算
  if (queue.length === 0 && spec.nodes.length > 0) {
    queue.push(spec.nodes[0].id);
    layerMap.set(spec.nodes[0].id, 0);
  }

  const remainingInDegree = new Map(inDegree);

  while (visited.size < spec.nodes.length) {
    if (queue.length === 0) {
      // 找到尚未访问且入度最小的节点打破环路
      let pick: FlowNode | undefined;
      let bestDeg = Number.POSITIVE_INFINITY;
      for (const node of spec.nodes) {
        if (visited.has(node.id)) continue;
        const deg = remainingInDegree.get(node.id) ?? 0;
        if (deg < bestDeg) {
          bestDeg = deg;
          pick = node;
        }
      }
      if (!pick) break;
      const parentLayers = (incoming.get(pick.id) ?? [])
        .filter((pid) => visited.has(pid))
        .map((pid) => (layerMap.get(pid) ?? 0) + 1);
      layerMap.set(pick.id, parentLayers.length > 0 ? Math.max(...parentLayers) : 0);
      queue.push(pick.id);
    }

    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);

    const currentLayer = layerMap.get(current) ?? 0;
    for (const next of outgoing.get(current) ?? []) {
      if (visited.has(next)) continue;
      const prevLayer = layerMap.get(next) ?? 0;
      layerMap.set(next, Math.max(prevLayer, currentLayer + 1));
      const nextDeg = (remainingInDegree.get(next) ?? 1) - 1;
      remainingInDegree.set(next, nextDeg);
      if (nextDeg <= 0) {
        queue.push(next);
      }
    }
  }

  // 按层聚合节点
  const maxLayer = Math.max(0, ...layerMap.values());
  const layers: FlowNode[][] = Array.from({ length: maxLayer + 1 }, () => []);
  for (const node of spec.nodes) {
    const layer = layerMap.get(node.id) ?? 0;
    layers[layer].push(node);
  }

  // 轻量重心法减少连线交叉
  const orderInLayer = new Map<string, number>();
  layers[0].forEach((node, idx) => orderInLayer.set(node.id, idx));

  for (let l = 1; l < layers.length; l += 1) {
    layers[l].sort((a, b) => {
      const avgParent = (id: string) => {
        const parents = (incoming.get(id) ?? []).filter((pid) => (layerMap.get(pid) ?? -1) < l);
        if (parents.length === 0) return nodeIndex.get(id) ?? 0;
        const sum = parents.reduce((acc, pid) => acc + (orderInLayer.get(pid) ?? 0), 0);
        return sum / parents.length;
      };
      const diff = avgParent(a.id) - avgParent(b.id);
      if (Math.abs(diff) > 1e-6) return diff;
      return (nodeIndex.get(a.id) ?? 0) - (nodeIndex.get(b.id) ?? 0);
    });
    layers[l].forEach((node, idx) => orderInLayer.set(node.id, idx));
  }

  // 检查是否存在回边与跨层边,以便预留外侧弧线空间避免穿过中间节点
  const hasBackEdge = spec.edges.some(
    (edge) => (layerMap.get(edge.to) ?? 0) <= (layerMap.get(edge.from) ?? 0)
  );
  const hasSkipEdge = spec.edges.some(
    (edge) => (layerMap.get(edge.to) ?? 0) > (layerMap.get(edge.from) ?? 0) + 1
  );
  const backEdgeMargin = hasBackEdge ? 48 : 0;
  const skipEdgeMargin = hasSkipEdge ? 46 : 0;

  const maxLayerCount = Math.max(1, ...layers.map((layer) => layer.length));
  const positionedMap = new Map<string, PositionedFlowNode>();
  const positionedNodes: PositionedFlowNode[] = [];

  let width: number;
  let height: number;

  if (direction === 'LR') {
    const contentHeight = maxLayerCount * NODE_HEIGHT + (maxLayerCount - 1) * LR_GAP_Y;
    const contentWidth = layers.length * NODE_WIDTH + (layers.length - 1) * LR_GAP_X;
    width = PADDING_X * 2 + contentWidth;
    height = PADDING_Y * 2 + skipEdgeMargin + contentHeight + backEdgeMargin;

    layers.forEach((layerNodes, layerIdx) => {
      const layerHeight = layerNodes.length * NODE_HEIGHT + (layerNodes.length - 1) * LR_GAP_Y;
      const startY = PADDING_Y + skipEdgeMargin + (contentHeight - layerHeight) / 2;
      const x = PADDING_X + layerIdx * (NODE_WIDTH + LR_GAP_X);

      layerNodes.forEach((node, orderIdx) => {
        const y = startY + orderIdx * (NODE_HEIGHT + LR_GAP_Y);
        const placed: PositionedFlowNode = {
          node,
          layer: layerIdx,
          order: orderIdx,
          x,
          y,
          width: NODE_WIDTH,
          height: NODE_HEIGHT,
        };
        positionedMap.set(node.id, placed);
        positionedNodes.push(placed);
      });
    });
  } else {
    const contentWidth = maxLayerCount * NODE_WIDTH + (maxLayerCount - 1) * TB_GAP_X;
    const contentHeight = layers.length * NODE_HEIGHT + (layers.length - 1) * TB_GAP_Y;
    width = PADDING_X * 2 + skipEdgeMargin + contentWidth + backEdgeMargin;
    height = PADDING_Y * 2 + contentHeight;

    layers.forEach((layerNodes, layerIdx) => {
      const layerWidth = layerNodes.length * NODE_WIDTH + (layerNodes.length - 1) * TB_GAP_X;
      const startX = PADDING_X + skipEdgeMargin + (contentWidth - layerWidth) / 2;
      const y = PADDING_Y + layerIdx * (NODE_HEIGHT + TB_GAP_Y);

      layerNodes.forEach((node, orderIdx) => {
        const x = startX + orderIdx * (NODE_WIDTH + TB_GAP_X);
        const placed: PositionedFlowNode = {
          node,
          layer: layerIdx,
          order: orderIdx,
          x,
          y,
          width: NODE_WIDTH,
          height: NODE_HEIGHT,
        };
        positionedMap.set(node.id, placed);
        positionedNodes.push(placed);
      });
    });
  }

  // 计算每条连线的贝塞尔曲线与标签中点
  const positionedEdges: PositionedFlowEdge[] = [];
  for (const edge of spec.edges) {
    const src = positionedMap.get(edge.from);
    const dst = positionedMap.get(edge.to);
    if (!src || !dst) continue;

    const isBackEdge = dst.layer <= src.layer;
    const isSkipEdge = dst.layer > src.layer + 1;
    let path: string;
    let labelX: number;
    let labelY: number;

    if (direction === 'LR') {
      if (isBackEdge) {
        const x1 = src.x + src.width / 2;
        const y1 = src.y + src.height;
        const x2 = dst.x + dst.width / 2;
        const y2 = dst.y + dst.height;
        const arcY = height - 16;
        path = `M ${x1} ${y1} C ${x1} ${arcY}, ${x2} ${arcY}, ${x2} ${y2}`;
        labelX = (x1 + x2) / 2;
        labelY = arcY - 6;
      } else if (isSkipEdge) {
        const x1 = src.x + src.width / 2;
        const y1 = src.y;
        const x2 = dst.x + dst.width / 2;
        const y2 = dst.y;
        const arcY = PADDING_Y + 4;
        path = `M ${x1} ${y1} C ${x1} ${arcY}, ${x2} ${arcY}, ${x2} ${y2}`;
        labelX = (x1 + x2) / 2;
        labelY = arcY + 12;
      } else {
        const x1 = src.x + src.width;
        const y1 = src.y + src.height / 2;
        const x2 = dst.x;
        const y2 = dst.y + dst.height / 2;
        const dx = Math.max(26, (x2 - x1) * 0.5);
        path = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
        labelX = (x1 + x2) / 2;
        labelY = (y1 + y2) / 2 - 10;
      }
    } else if (isBackEdge) {
      const x1 = src.x + src.width;
      const y1 = src.y + src.height / 2;
      const x2 = dst.x + dst.width;
      const y2 = dst.y + dst.height / 2;
      const arcX = width - 16;
      path = `M ${x1} ${y1} C ${arcX} ${y1}, ${arcX} ${y2}, ${x2} ${y2}`;
      labelX = arcX - 10;
      labelY = (y1 + y2) / 2;
    } else if (isSkipEdge) {
      const x1 = src.x;
      const y1 = src.y + src.height / 2;
      const x2 = dst.x;
      const y2 = dst.y + dst.height / 2;
      const arcX = PADDING_X + 4;
      path = `M ${x1} ${y1} C ${arcX} ${y1}, ${arcX} ${y2}, ${x2} ${y2}`;
      labelX = arcX + 18;
      labelY = (y1 + y2) / 2;
    } else {
      const x1 = src.x + src.width / 2;
      const y1 = src.y + src.height;
      const x2 = dst.x + dst.width / 2;
      const y2 = dst.y;
      const dy = Math.max(24, (y2 - y1) * 0.5);
      path = `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`;
      labelX = (x1 + x2) / 2 + (x1 === x2 ? 0 : 8);
      labelY = (y1 + y2) / 2;
    }

    positionedEdges.push({
      edge,
      key: edgeKey(edge.from, edge.to),
      isBackEdge,
      path,
      labelX,
      labelY,
    });
  }

  return {
    direction,
    width,
    height,
    nodes: positionedNodes,
    edges: positionedEdges,
  };
}

export interface FlowVisualTokens {
  canvasBg: string;
  nodeFill: string;
  nodeBorder: string;
  textPrimary: string;
  textSecondary: string;
  edgeStroke: string;
  edgeActive: string;
  edgeLabelBg: string;
  kindAccent: Record<FlowNodeKind, { accent: string; softBg: string; badge: string }>;
}

export function getFlowVisualTokens(theme: ChartTheme): FlowVisualTokens {
  const base = getChartThemeTokens(theme);
  const isDark = theme === 'dark';
  return {
    canvasBg: isDark ? '#111827' : '#FFFFFF',
    nodeFill: isDark ? '#1F2937' : '#FFFFFF',
    nodeBorder: isDark ? '#374151' : '#D1D5DB',
    textPrimary: base.textPrimary,
    textSecondary: base.textSecondary,
    edgeStroke: isDark ? '#6B7280' : '#94A3B8',
    edgeActive: base.palette[0],
    edgeLabelBg: isDark ? '#111827' : '#F8FAFC',
    kindAccent: {
      start: {
        accent: base.palette[1],
        softBg: isDark ? 'rgba(52, 211, 153, 0.14)' : 'rgba(16, 185, 129, 0.08)',
        badge: '起点',
      },
      process: {
        accent: base.palette[0],
        softBg: isDark ? 'rgba(96, 165, 250, 0.12)' : 'rgba(37, 99, 235, 0.06)',
        badge: '步骤',
      },
      decision: {
        accent: base.palette[2],
        softBg: isDark ? 'rgba(251, 191, 36, 0.14)' : 'rgba(245, 158, 11, 0.09)',
        badge: '判断',
      },
      highlight: {
        accent: base.palette[4],
        softBg: isDark ? 'rgba(167, 139, 250, 0.16)' : 'rgba(139, 92, 246, 0.09)',
        badge: '核心',
      },
      end: {
        accent: base.palette[3],
        softBg: isDark ? 'rgba(248, 113, 113, 0.14)' : 'rgba(239, 68, 68, 0.08)',
        badge: '结果',
      },
    },
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateText(text: string, maxChars: number): string {
  return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;
}

/**
 * 离屏渲染交互流程图为独立矢量 SVG 字符串(不依赖 DOM,浏览器导出与 Node 单测通用)。
 */
export function renderFlowToSvgString(
  spec: FlowSpec,
  options: {
    theme?: ChartTheme;
    direction?: FlowDirection;
    includeTitle?: boolean;
  } = {}
): string {
  const theme = options.theme ?? 'light';
  const layout = layoutFlowSpec(spec, options.direction);
  const tokens = getFlowVisualTokens(theme);
  const titleOffset = options.includeTitle && (spec.title || spec.subtitle) ? 44 : 0;
  const totalWidth = layout.width;
  const totalHeight = layout.height + titleOffset;
  const markerId = `flow-arrow-${theme}`;

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${totalHeight}" viewBox="0 0 ${totalWidth} ${totalHeight}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'PingFang SC', 'Microsoft YaHei', sans-serif">`,
    `<rect x="0" y="0" width="${totalWidth}" height="${totalHeight}" fill="${tokens.canvasBg}" rx="12"/>`,
    `<defs><marker id="${markerId}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="${tokens.edgeStroke}"/></marker></defs>`,
  ];

  if (titleOffset > 0) {
    if (spec.title) {
      parts.push(
        `<text x="24" y="26" font-size="15" font-weight="600" fill="${tokens.textPrimary}">${escapeXml(spec.title)}</text>`
      );
    }
    if (spec.subtitle) {
      parts.push(
        `<text x="24" y="42" font-size="11.5" fill="${tokens.textSecondary}">${escapeXml(spec.subtitle)}</text>`
      );
    }
  }

  parts.push(`<g transform="translate(0, ${titleOffset})">`);

  for (const item of layout.edges) {
    const dash = item.isBackEdge ? ' stroke-dasharray="5 4"' : '';
    parts.push(
      `<path d="${item.path}" fill="none" stroke="${tokens.edgeStroke}" stroke-width="1.8"${dash} marker-end="url(#${markerId})"/>`
    );
    if (item.edge.label) {
      const text = truncateText(item.edge.label, 14);
      const pillW = Math.max(32, text.length * 8 + 12);
      parts.push(
        `<rect x="${item.labelX - pillW / 2}" y="${item.labelY - 10}" width="${pillW}" height="18" rx="9" fill="${tokens.edgeLabelBg}" stroke="${tokens.nodeBorder}" stroke-width="0.8"/>`
      );
      parts.push(
        `<text x="${item.labelX}" y="${item.labelY + 3}" text-anchor="middle" font-size="10.5" fill="${tokens.textSecondary}">${escapeXml(text)}</text>`
      );
    }
  }

  for (const item of layout.nodes) {
    const style = tokens.kindAccent[item.node.kind];
    const rx = item.node.kind === 'start' || item.node.kind === 'end' ? 24 : 10;
    const label = truncateText(item.node.label, 18);
    const summary = item.node.summary ? truncateText(item.node.summary, 22) : '';
    const cx = item.x + item.width / 2;
    const labelY = summary ? item.y + 27 : item.y + 37;

    parts.push(
      `<rect x="${item.x}" y="${item.y}" width="${item.width}" height="${item.height}" rx="${rx}" fill="${tokens.nodeFill}" stroke="${style.accent}" stroke-width="1.8"/>`
    );
    parts.push(
      `<rect x="${item.x}" y="${item.y}" width="${item.width}" height="${item.height}" rx="${rx}" fill="${style.softBg}"/>`
    );
    parts.push(
      `<text x="${cx}" y="${labelY}" text-anchor="middle" font-size="13" font-weight="600" fill="${tokens.textPrimary}">${escapeXml(label)}</text>`
    );
    if (summary) {
      parts.push(
        `<text x="${cx}" y="${item.y + 46}" text-anchor="middle" font-size="11" fill="${tokens.textSecondary}">${escapeXml(summary)}</text>`
      );
    }
  }

  parts.push('</g></svg>');
  return parts.join('');
}
