import { CHART_TYPES, type ChartSeries, type ChartSpec, type ChartType } from './index.js';
import { sanitizeChartSpec } from './validate.js';

export interface MarkdownTableParseOptions {
  /** 可选覆盖图表标题（若未指定且 Markdown 表格前紧邻标题行，会自动提取）。 */
  title?: string;
  /** 可选覆盖默认推断的图表类型。 */
  type?: ChartType;
  /** 最少有效数据行数，默认 1（DOM 表格自动增强场景可设为 2 避免误伤单行布局表）。 */
  minRows?: number;
}

const VALID_CHART_TYPE_SET = new Set<string>(CHART_TYPES);

const TIME_LABEL_PATTERNS = [
  /^\d{4}(?:[-/.年]\d{1,2}(?:[-/.月]\d{1,2}日?)?)?$/,
  /^Q[1-4](?:\s*\d{2,4})?$/i,
  /^第?[1-4一二三四]季度$/,
  /^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?:\s*\d{2,4})?$/i,
  /^(?:1[0-2]|[1-9])月$/,
  /^(?:周|星期)[一二三四五六日天]$/,
  /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/i,
  /^(?:Day|Week|Step|Epoch|Iter|Phase|V)\s*\d+$/i,
];

const PIE_HEADER_PATTERN = /(占比|份额|比例|比重|分布|share|ratio|percent|proportion)/i;

/**
 * 解析表格单元格中的数值，容忍千分位逗号、常见货币符号与百分号。
 * 返回 `{ value, isPercent }`，非纯数值文本返回 `null`。
 */
export function parseTableNumber(raw: string): { value: number; isPercent: boolean } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const isPercent = trimmed.endsWith('%');
  let cleaned = isPercent ? trimmed.slice(0, -1).trim() : trimmed;
  // 去除常见前导货币符号（支持负号在货币符号前或后，如 -$12.5 或 $-12.5）
  cleaned = cleaned.replace(/^([+-]?)\s*[¥$€£￥]\s*/, '$1');
  cleaned = cleaned.replace(/,/g, '');

  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) {
    return null;
  }
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  return { value, isPercent };
}

function extractHeaderUnit(header: string): { name: string; unit?: string } {
  const trimmed = header.trim();
  const match = trimmed.match(/^(.*?)\s*[（(]([^()（）]{1,16})[)）]\s*$/);
  if (!match) return { name: trimmed };
  const name = match[1].trim();
  const unit = match[2].trim();
  if (!name || !unit) return { name: trimmed };
  return { name, unit };
}

function inferChartType(
  xAxis: readonly string[],
  series: readonly ChartSeries[],
  unit: string | undefined,
  numericHeaders: readonly string[]
): ChartType {
  if (series.length === 1) {
    const data = series[0].data;
    const allNonNegative = data.every((n) => n >= 0);
    const total = data.reduce((sum, n) => sum + n, 0);
    const looksPercentSum = unit === '%' && total >= 95 && total <= 105;
    const looksPieHeader = PIE_HEADER_PATTERN.test(numericHeaders[0] ?? '');
    if (allNonNegative && total > 0 && data.length >= 2 && data.length <= 10 && (looksPercentSum || looksPieHeader)) {
      return 'pie';
    }
  }

  if (xAxis.length >= 4) {
    const timeMatches = xAxis.filter((label) => TIME_LABEL_PATTERNS.some((re) => re.test(label.trim()))).length;
    if (timeMatches >= Math.ceil(xAxis.length * 0.75)) {
      return 'line';
    }
  }

  return 'bar';
}

/**
 * 将二维表格（表头 + 数据行）转换为经过白名单清洗的 `ChartSpec`。
 * 若不包含有效数值列或有效行数不足，返回 `null`。
 */
export function parseTableGridToChartSpec(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
  options: MarkdownTableParseOptions = {}
): ChartSpec | null {
  const minRows = Math.max(1, Math.floor(options.minRows ?? 1));
  if (headers.length < 2 || rows.length < minRows) return null;

  const colCount = headers.length;
  const candidateCols: {
    index: number;
    rawHeader: string;
    name: string;
    unit?: string;
    percentCount: number;
    validCount: number;
  }[] = [];

  for (let col = 1; col < colCount; col++) {
    const rawHeader = (headers[col] ?? '').trim();
    if (!rawHeader) continue;

    let nonEmptyCount = 0;
    let validCount = 0;
    let percentCount = 0;

    for (const row of rows) {
      const cell = (row[col] ?? '').trim();
      if (!cell) continue;
      nonEmptyCount++;
      const parsed = parseTableNumber(cell);
      if (parsed) {
        validCount++;
        if (parsed.isPercent) percentCount++;
      }
    }

    if (validCount >= minRows && nonEmptyCount > 0 && validCount / nonEmptyCount >= 0.6) {
      const { name, unit } = extractHeaderUnit(rawHeader);
      candidateCols.push({ index: col, rawHeader, name, unit, percentCount, validCount });
    }
  }

  if (candidateCols.length === 0) return null;

  // 仅保留所有选中数值列都具备有效数值的行，避免过滤单个缺失值导致类目与数据错位。
  const xAxis: string[] = [];
  const seriesData: number[][] = candidateCols.map(() => []);

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const parsedValues: number[] = [];
    let rowValid = true;

    for (const col of candidateCols) {
      const parsed = parseTableNumber(row[col.index] ?? '');
      if (!parsed) {
        rowValid = false;
        break;
      }
      parsedValues.push(parsed.value);
    }

    if (!rowValid) continue;

    const category = (row[0] ?? '').trim() || `#${xAxis.length + 1}`;
    xAxis.push(category);
    for (let s = 0; s < candidateCols.length; s++) {
      seriesData[s].push(parsedValues[s]);
    }
  }

  if (xAxis.length < minRows) return null;

  const series: ChartSeries[] = candidateCols.map((col, idx) => ({
    name: col.name,
    data: seriesData[idx],
  }));

  // 若所有数值列共享同一单位，或所有单元格均以 % 结尾，则提升为统一 unit。
  let sharedUnit: string | undefined;
  const units = candidateCols.map((c) => c.unit).filter((u): u is string => Boolean(u));
  if (units.length === candidateCols.length && new Set(units).size === 1) {
    sharedUnit = units[0];
  } else if (candidateCols.every((c) => c.percentCount === c.validCount && c.validCount > 0)) {
    sharedUnit = '%';
  }

  const inferredType =
    options.type && VALID_CHART_TYPE_SET.has(options.type)
      ? options.type
      : inferChartType(
          xAxis,
          series,
          sharedUnit,
          candidateCols.map((c) => c.rawHeader)
        );

  const candidate: Record<string, unknown> = {
    type: inferredType,
    xAxis,
    series,
  };
  if (options.title?.trim()) {
    candidate.title = options.title.trim();
  }
  if (sharedUnit) {
    candidate.unit = sharedUnit;
  }

  return sanitizeChartSpec(candidate);
}

function splitMarkdownRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1);

  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '\\' && trimmed[i + 1] === '|') {
      current += '|';
      i++;
    } else if (ch === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function isSeparatorRow(line: string, expectedCols: number): boolean {
  if (!line.includes('-')) return false;
  const cells = splitMarkdownRow(line);
  if (cells.length < 2 || (expectedCols >= 2 && cells.length !== expectedCols)) return false;
  return cells.every((cell) => /^:?-{2,}:?$/.test(cell));
}

/**
 * 从 GFM Markdown 管道表格文本解析并转换为 `ChartSpec`。
 * 若文本中不包含合法的数值型 Markdown 表格，返回 `null`。
 */
export function parseMarkdownTableToChartSpec(
  markdown: string,
  options: MarkdownTableParseOptions = {}
): ChartSpec | null {
  if (typeof markdown !== 'string' || !markdown.includes('|')) return null;

  const lines = markdown.split(/\r?\n/);
  let headingTitle: string | undefined;

  for (let i = 0; i < lines.length - 1; i++) {
    const rawLine = lines[i].trim();
    if (!rawLine) continue;

    const headingMatch = rawLine.match(/^#{1,6}\s+(.+?)\s*#*$/);
    if (headingMatch) {
      headingTitle = headingMatch[1].trim();
      continue;
    }

    if (!rawLine.includes('|')) continue;
    const headers = splitMarkdownRow(rawLine);
    if (headers.length < 2) continue;

    const sepLine = lines[i + 1].trim();
    if (!isSeparatorRow(sepLine, headers.length)) continue;

    const rows: string[][] = [];
    for (let j = i + 2; j < lines.length; j++) {
      const rowLine = lines[j].trim();
      if (!rowLine || !rowLine.includes('|')) break;
      const cells = splitMarkdownRow(rowLine);
      if (cells.length < 2) break;
      rows.push(cells);
    }

    const spec = parseTableGridToChartSpec(headers, rows, {
      ...options,
      title: options.title ?? headingTitle,
    });
    if (spec) return spec;
  }

  return null;
}
