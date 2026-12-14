import type { ChartSeries, ChartSpec, ChartSpecParseResult, ChartType } from './index.js';
import { CHART_TYPES, CHART_SPEC_LIMITS } from './index.js';

/**
 * ChartSpec 解析失败错误。
 * `stage` 标记失败发生的阶段,便于前端降级决策与回归排查(Step 8):
 * - `'json'`:JSON.parse 失败(流式未闭合/格式错误)
 * - `'shape'`:结构不满足协议最小要求(缺 type / series 非法等)
 */
export class ChartSpecParseError extends Error {
  readonly stage: 'json' | 'shape';

  constructor(message: string, stage: 'json' | 'shape') {
    super(message);
    this.name = 'ChartSpecParseError';
    this.stage = stage;
  }
}

/** JSON.parse 但永不抛出的包装(流式场景下 code 可能不完整)。 */
function safeJsonParse(raw: string): { ok: true; value: unknown } | { ok: false; message: string } {
  try {
    return { ok: true, value: JSON.parse(raw) as unknown };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, message };
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 原型污染防御:这三个键名无论出现在哪一层都直接丢弃。 */
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isChartType(value: unknown): value is ChartType {
  return typeof value === 'string' && (CHART_TYPES as readonly string[]).includes(value);
}

/** 字符串清洗:非字符串视为缺失;过长截断。 */
function sanitizeString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.length > CHART_SPEC_LIMITS.maxStringLength
    ? value.slice(0, CHART_SPEC_LIMITS.maxStringLength)
    : value;
  return trimmed.length > 0 ? trimmed : undefined;
}

/** 数值清洗:仅接受有限数字,其余(null/NaN/Infinity/字符串)剔除。 */
function sanitizeNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** X 轴标签清洗:非数组丢弃整个字段;数组内非字符串项剔除,超长截断。 */
function sanitizeXAxis(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const labels: string[] = [];
  for (const item of value) {
    const label = sanitizeString(item);
    if (label !== undefined) labels.push(label);
  }
  return labels.length > 0 ? labels : undefined;
}

/** 系列清洗:白名单拷贝 `{ name, data }`,未知键剔除,数值/上限清洗。 */
function sanitizeSeries(value: unknown): ChartSeries | null {
  if (!isPlainObject(value)) return null;
  const name = sanitizeString(value.name);
  const data = Array.isArray(value.data)
    ? value.data
        .map((item) => sanitizeNumber(item))
        .filter((item): item is number => item !== undefined)
        .slice(0, CHART_SPEC_LIMITS.maxDataPoints)
    : [];
  if (name === undefined || data.length === 0) return null;
  return { name, data };
}

/**
 * 严格白名单清洗(导出的核心函数):
 *
 * 整体非法(返回 `null`)——模型意图无法确定,前端应降级回源码:
 * - 非普通对象输入
 * - `type` 缺失或不在 `CHART_TYPES` 枚举内
 * - `series` 缺失 / 非数组 / 清洗后为空(所有系列均非法)
 *
 * 容错清洗(剔除/截断,不导致整体失败)——类 GPT 兜底体验:
 * - 任何层级未知字段静默剔除
 * - 可选字段类型不符(如 `title: 123`)按缺失处理
 * - `data` 中 null/NaN/Infinity/非数值剔除;全空则该系列非法
 * - `xAxis` 非字符串项剔除,非数组则丢弃整个字段
 * - 超上限(系列数/点数/字符串长度)截断
 * - `__proto__` / `constructor` / `prototype` 键直接丢弃(原型污染防御)
 *
 * 返回值是深拷贝,与输入不共享任何引用。
 */
export function sanitizeChartSpec(input: unknown): ChartSpec | null {
  if (!isPlainObject(input)) return null;
  if (!isChartType(input.type)) return null;
  if (!Array.isArray(input.series)) return null;

  const series: ChartSeries[] = [];
  // 先清洗、再计数:非法系列不占名额。若先截断到上限,前半段的非法系列会把后面的合法系列挡在外面,
  // 极端情况下(前 24 个全非法)整张图会被拒绝,而模型其实给了可画的数据。
  for (const item of input.series) {
    if (series.length >= CHART_SPEC_LIMITS.maxSeries) break;
    const sanitized = sanitizeSeries(item);
    if (sanitized !== null) series.push(sanitized);
  }
  if (series.length === 0) return null;

  const spec: ChartSpec = { type: input.type, series };
  const title = sanitizeString(input.title);
  const subtitle = sanitizeString(input.subtitle);
  const unit = sanitizeString(input.unit);
  const xAxis = sanitizeXAxis(input.xAxis);
  const stacked = typeof input.stacked === 'boolean' ? input.stacked : undefined;
  if (title !== undefined) spec.title = title;
  if (subtitle !== undefined) spec.subtitle = subtitle;
  if (unit !== undefined) spec.unit = unit;
  if (xAxis !== undefined) spec.xAxis = xAxis;
  if (stacked !== undefined) spec.stacked = stacked;
  return spec;
}

/**
 * 前端流式场景入口:`JSON.parse` + 白名单校验,永不抛出。
 * 失败时返回 `stage: 'json'`(语法)或 `'shape'`(结构),
 * 调用方可据此降级回默认 FenceCodeBlock(children)。
 */
export function parseChartSpec(raw: string): ChartSpecParseResult {
  const parsed = safeJsonParse(raw);
  if (!parsed.ok) {
    return { ok: false, error: new ChartSpecParseError(parsed.message, 'json') };
  }
  const spec = sanitizeChartSpec(parsed.value);
  if (spec === null) {
    return { ok: false, error: new ChartSpecParseError('input does not match ChartSpec protocol', 'shape') };
  }
  return { ok: true, spec };
}
