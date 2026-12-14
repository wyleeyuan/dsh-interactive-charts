/**
 * FlowSpec 声明式交互流程图协议。
 *
 * 设计目标:模型只需输出极简的节点、连线与可选分步讲解 JSON,
 * 插件端自动完成拓扑分层排版、交互式 SVG 渲染、点击节点查看详情、
 * 逐步高亮讲解与明暗主题适配。
 */

export type FlowDirection = 'LR' | 'TB';
export const FLOW_DIRECTIONS = ['LR', 'TB'] as const;

export type FlowNodeKind = 'start' | 'process' | 'decision' | 'highlight' | 'end';
export const FLOW_NODE_KINDS = ['start', 'process', 'decision', 'highlight', 'end'] as const;

export const FLOW_SPEC_LIMITS = {
  /** 最多节点数(超出截断)。 */
  maxNodes: 20,
  /** 最多连线数(超出截断)。 */
  maxEdges: 40,
  /** 最多分步讲解步数(超出截断)。 */
  maxSteps: 16,
  /** 标题、节点名、边标签等短文本最大长度。 */
  maxStringLength: 120,
  /** 节点详解与分步解说最大长度。 */
  maxDetailLength: 400,
} as const;

export interface FlowNode {
  id: string;
  label: string;
  summary?: string;
  detail?: string;
  kind: FlowNodeKind;
}

export interface FlowEdge {
  from: string;
  to: string;
  label?: string;
}

export interface FlowStep {
  title: string;
  description: string;
  nodes: string[];
  edges?: string[];
}

export interface FlowSpec {
  title?: string;
  subtitle?: string;
  direction: FlowDirection;
  nodes: FlowNode[];
  edges: FlowEdge[];
  steps?: FlowStep[];
}

export class FlowSpecParseError extends Error {
  readonly stage: 'json' | 'schema';

  constructor(stage: 'json' | 'schema', message: string) {
    super(message);
    this.name = 'FlowSpecParseError';
    this.stage = stage;
  }
}

export type FlowSpecParseResult =
  | { ok: true; spec: FlowSpec }
  | { ok: false; error: FlowSpecParseError };

const VALID_DIRECTIONS = new Set<string>(FLOW_DIRECTIONS);
const VALID_KINDS = new Set<string>(FLOW_NODE_KINDS);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanString(value: unknown, maxLen: number = FLOW_SPEC_LIMITS.maxStringLength): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

export function edgeKey(from: string, to: string): string {
  return `${from}->${to}`;
}

/**
 * 清洗并验证 FlowSpec。
 * 严格白名单:剔除所有样式/坐标等非法字段;过滤指向不存在节点的边与自环;
 * 未指定 direction 时根据节点数与分支度自动选择 LR 或 TB。
 */
export function sanitizeFlowSpec(input: unknown): FlowSpec {
  if (!isPlainObject(input)) {
    throw new FlowSpecParseError('schema', 'FlowSpec must be a JSON object');
  }

  if (!Array.isArray(input.nodes) || input.nodes.length === 0) {
    throw new FlowSpecParseError('schema', 'FlowSpec.nodes must be a non-empty array');
  }

  const nodes: FlowNode[] = [];
  const seenIds = new Set<string>();

  for (const rawNode of input.nodes) {
    if (nodes.length >= FLOW_SPEC_LIMITS.maxNodes) break;
    if (!isPlainObject(rawNode)) continue;

    const id = cleanString(rawNode.id, 64);
    if (!id || seenIds.has(id)) continue;
    // 若模型漏写 label,用 id 兜底,避免连带丢弃该节点及其全部连线导致链路断裂。
    const label = cleanString(rawNode.label) ?? id;

    seenIds.add(id);
    const rawKind = typeof rawNode.kind === 'string' ? rawNode.kind.trim().toLowerCase() : '';
    const kind: FlowNodeKind = VALID_KINDS.has(rawKind) ? (rawKind as FlowNodeKind) : 'process';

    const node: FlowNode = { id, label, kind };
    const summary = cleanString(rawNode.summary);
    if (summary) node.summary = summary;
    const detail = cleanString(rawNode.detail, FLOW_SPEC_LIMITS.maxDetailLength);
    if (detail) node.detail = detail;
    nodes.push(node);
  }

  if (nodes.length < 2) {
    throw new FlowSpecParseError('schema', 'FlowSpec.nodes must contain at least 2 valid unique nodes');
  }

  const edges: FlowEdge[] = [];
  const seenEdges = new Set<string>();
  if (Array.isArray(input.edges)) {
    for (const rawEdge of input.edges) {
      if (edges.length >= FLOW_SPEC_LIMITS.maxEdges) break;
      if (!isPlainObject(rawEdge)) continue;

      const from = cleanString(rawEdge.from, 64);
      const to = cleanString(rawEdge.to, 64);
      if (!from || !to || from === to) continue;
      if (!seenIds.has(from) || !seenIds.has(to)) continue;

      const key = edgeKey(from, to);
      if (seenEdges.has(key)) continue;
      seenEdges.add(key);

      const edge: FlowEdge = { from, to };
      const label = cleanString(rawEdge.label, 48);
      if (label) edge.label = label;
      edges.push(edge);
    }
  }

  let steps: FlowStep[] | undefined;
  if (Array.isArray(input.steps)) {
    const cleanedSteps: FlowStep[] = [];
    for (const rawStep of input.steps) {
      if (cleanedSteps.length >= FLOW_SPEC_LIMITS.maxSteps) break;
      if (!isPlainObject(rawStep)) continue;

      const title = cleanString(rawStep.title);
      const description = cleanString(rawStep.description, FLOW_SPEC_LIMITS.maxDetailLength);
      if (!title || !description) continue;

      const stepNodes: string[] = [];
      const seenStepNodes = new Set<string>();
      if (Array.isArray(rawStep.nodes)) {
        for (const nid of rawStep.nodes) {
          const cleanedId = cleanString(nid, 64);
          if (cleanedId && seenIds.has(cleanedId) && !seenStepNodes.has(cleanedId)) {
            seenStepNodes.add(cleanedId);
            stepNodes.push(cleanedId);
          }
        }
      }
      if (stepNodes.length === 0) continue;

      const step: FlowStep = { title, description, nodes: stepNodes };
      if (Array.isArray(rawStep.edges)) {
        const stepEdges: string[] = [];
        const seenStepEdges = new Set<string>();
        for (const rawStepEdge of rawStep.edges) {
          let normalized: string | undefined;
          if (typeof rawStepEdge === 'string') {
            const parts = rawStepEdge.split('->');
            if (parts.length === 2) {
              const from = cleanString(parts[0], 64);
              const to = cleanString(parts[1], 64);
              if (from && to) normalized = edgeKey(from, to);
            }
          } else if (isPlainObject(rawStepEdge)) {
            const from = cleanString(rawStepEdge.from, 64);
            const to = cleanString(rawStepEdge.to, 64);
            if (from && to) normalized = edgeKey(from, to);
          }
          if (normalized && seenEdges.has(normalized) && !seenStepEdges.has(normalized)) {
            seenStepEdges.add(normalized);
            stepEdges.push(normalized);
          }
        }
        if (stepEdges.length > 0) step.edges = stepEdges;
      }

      cleanedSteps.push(step);
    }
    if (cleanedSteps.length > 0) {
      steps = cleanedSteps;
    }
  }

  const rawDirection = typeof input.direction === 'string' ? input.direction.trim().toUpperCase() : '';
  const direction: FlowDirection = VALID_DIRECTIONS.has(rawDirection)
    ? (rawDirection as FlowDirection)
    : nodes.length <= 5
      ? 'LR'
      : 'TB';

  const spec: FlowSpec = {
    direction,
    nodes,
    edges,
  };

  const title = cleanString(input.title);
  if (title) spec.title = title;
  const subtitle = cleanString(input.subtitle);
  if (subtitle) spec.subtitle = subtitle;
  if (steps) spec.steps = steps;

  return spec;
}

export function parseFlowSpec(source: string): FlowSpecParseResult {
  if (typeof source !== 'string' || !source.trim()) {
    return { ok: false, error: new FlowSpecParseError('json', 'Empty flow source') };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid JSON';
    return { ok: false, error: new FlowSpecParseError('json', message) };
  }

  try {
    const spec = sanitizeFlowSpec(parsed);
    return { ok: true, spec };
  } catch (err) {
    if (err instanceof FlowSpecParseError) {
      return { ok: false, error: err };
    }
    return {
      ok: false,
      error: new FlowSpecParseError('schema', err instanceof Error ? err.message : 'Invalid flow spec'),
    };
  }
}

/**
 * 为流程图生成逐步讲解序列:
 * 优先使用模型给出的 `spec.steps`,若未提供则按节点声明顺序自动生成默认分步讲解,
 * 保证每张流程图都天然支持「上一步 / 下一步」交互演示。
 */
export function buildFlowWalkthrough(spec: FlowSpec): FlowStep[] {
  if (spec.steps && spec.steps.length > 0) {
    return spec.steps;
  }

  return spec.nodes.map((node, index) => {
    const outgoing = spec.edges
      .filter((edge) => edge.from === node.id)
      .map((edge) => edgeKey(edge.from, edge.to));
    const description =
      node.detail ??
      node.summary ??
      (outgoing.length > 0
        ? `当前处于「${node.label}」阶段，随后流向下一环节。`
        : `到达「${node.label}」阶段。`);
    return {
      title: `${index + 1}. ${node.label}`,
      description,
      nodes: [node.id],
      edges: outgoing.length > 0 ? outgoing : undefined,
    };
  });
}
