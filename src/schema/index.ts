/**
 * ChartSpec 极简声明式协议(Step 2 定稿)。
 *
 * 设计目标:模型只输出图表类型、标题、轴定义与数据系列,
 * 不裸写复杂 ECharts JSON;所有字段经 `sanitizeChartSpec`
 * 白名单清洗后方可进入编译层(Step 3)与前端(Step 4)。
 */

export type ChartType = 'bar' | 'line' | 'area' | 'pie';

/** 合法图表类型枚举(协议元数据,供 Step 6 提示词引用)。 */
export const CHART_TYPES = ['bar', 'line', 'area', 'pie'] as const;

/** 协议安全上限:超限不报错,由清洗规则截断到上限(类 GPT 容错)。 */
export const CHART_SPEC_LIMITS = {
  /** 最多系列数(超出截断)。 */
  maxSeries: 24,
  /** 每系列最多数据点数(超出截断)。 */
  maxDataPoints: 2400,
  /** title / subtitle / unit / name 等字符串字段最大长度(超出截断)。 */
  maxStringLength: 200,
} as const;

export interface ChartSeries {
  name: string;
  data: number[];
}

export interface ChartSpec {
  /** 图表类型,必填,四选一。 */
  type: ChartType;
  /** 主标题,可选。 */
  title?: string;
  /** 副标题,可选。 */
  subtitle?: string;
  /** X 轴类目标签(仅类目轴场景),可选。 */
  xAxis?: string[];
  /** 数值单位,可选(用于轴/Tooltip 后缀)。 */
  unit?: string;
  /** 是否堆叠(柱/面积图),可选。 */
  stacked?: boolean;
  /** 数据系列,必填,至少 1 项。 */
  series: ChartSeries[];
}

/** 解析结果:成功返回清洗后的 spec,失败返回带阶段的错误。 */
export type ChartSpecParseResult =
  | { ok: true; spec: ChartSpec }
  | { ok: false; error: import('./validate.js').ChartSpecParseError };

export { sanitizeChartSpec, parseChartSpec, ChartSpecParseError } from './validate.js';
export {
  CHART_THEMES,
  getChartThemeTokens,
  type ChartTheme,
  type ChartThemeTokens,
} from './theme.js';
export {
  compileChartSpec,
  type CompileChartOptions,
  type CompiledEChartsOption,
} from './compile.js';
export {
  parseMarkdownTableToChartSpec,
  parseTableGridToChartSpec,
  parseTableNumber,
  type MarkdownTableParseOptions,
} from './table.js';
export {
  FLOW_DIRECTIONS,
  FLOW_NODE_KINDS,
  FLOW_SPEC_LIMITS,
  FlowSpecParseError,
  buildFlowWalkthrough,
  edgeKey,
  parseFlowSpec,
  sanitizeFlowSpec,
  type FlowDirection,
  type FlowEdge,
  type FlowNode,
  type FlowNodeKind,
  type FlowSpec,
  type FlowSpecParseResult,
  type FlowStep,
} from './flow.js';
export {
  getFlowVisualTokens,
  layoutFlowSpec,
  renderFlowToSvgString,
  type FlowLayoutResult,
  type FlowVisualTokens,
  type PositionedFlowEdge,
  type PositionedFlowNode,
} from './flowLayout.js';
