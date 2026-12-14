// src/schema/validate.ts
var ChartSpecParseError = class extends Error {
  stage;
  constructor(message, stage) {
    super(message);
    this.name = "ChartSpecParseError";
    this.stage = stage;
  }
};
function safeJsonParse(raw) {
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, message };
  }
}
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isChartType(value) {
  return typeof value === "string" && CHART_TYPES.includes(value);
}
function sanitizeString(value) {
  if (typeof value !== "string") return void 0;
  const trimmed = value.length > CHART_SPEC_LIMITS.maxStringLength ? value.slice(0, CHART_SPEC_LIMITS.maxStringLength) : value;
  return trimmed.length > 0 ? trimmed : void 0;
}
function sanitizeNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : void 0;
}
function sanitizeXAxis(value) {
  if (!Array.isArray(value)) return void 0;
  const labels = [];
  for (const item of value) {
    const label = sanitizeString(item);
    if (label !== void 0) labels.push(label);
  }
  return labels.length > 0 ? labels : void 0;
}
function sanitizeSeries(value) {
  if (!isPlainObject(value)) return null;
  const name = sanitizeString(value.name);
  const data = Array.isArray(value.data) ? value.data.map((item) => sanitizeNumber(item)).filter((item) => item !== void 0).slice(0, CHART_SPEC_LIMITS.maxDataPoints) : [];
  if (name === void 0 || data.length === 0) return null;
  return { name, data };
}
function sanitizeChartSpec(input) {
  if (!isPlainObject(input)) return null;
  if (!isChartType(input.type)) return null;
  if (!Array.isArray(input.series)) return null;
  const series = [];
  for (const item of input.series) {
    if (series.length >= CHART_SPEC_LIMITS.maxSeries) break;
    const sanitized = sanitizeSeries(item);
    if (sanitized !== null) series.push(sanitized);
  }
  if (series.length === 0) return null;
  const spec = { type: input.type, series };
  const title = sanitizeString(input.title);
  const subtitle = sanitizeString(input.subtitle);
  const unit = sanitizeString(input.unit);
  const xAxis = sanitizeXAxis(input.xAxis);
  const stacked = typeof input.stacked === "boolean" ? input.stacked : void 0;
  if (title !== void 0) spec.title = title;
  if (subtitle !== void 0) spec.subtitle = subtitle;
  if (unit !== void 0) spec.unit = unit;
  if (xAxis !== void 0) spec.xAxis = xAxis;
  if (stacked !== void 0) spec.stacked = stacked;
  return spec;
}
function parseChartSpec(raw) {
  const parsed = safeJsonParse(raw);
  if (!parsed.ok) {
    return { ok: false, error: new ChartSpecParseError(parsed.message, "json") };
  }
  const spec = sanitizeChartSpec(parsed.value);
  if (spec === null) {
    return { ok: false, error: new ChartSpecParseError("input does not match ChartSpec protocol", "shape") };
  }
  return { ok: true, spec };
}

// src/schema/theme.ts
var CHART_THEMES = ["light", "dark"];
var LIGHT_TOKENS = {
  theme: "light",
  palette: [
    "#2563EB",
    // blue
    "#10B981",
    // emerald
    "#F59E0B",
    // amber
    "#EF4444",
    // rose-red
    "#8B5CF6",
    // violet
    "#06B6D4",
    // cyan
    "#EC4899",
    // pink
    "#64748B"
    // slate
  ],
  backgroundColor: "transparent",
  textPrimary: "#111827",
  textSecondary: "#6B7280",
  axisLine: "#E5E7EB",
  splitLine: "#F3F4F6",
  tooltipBg: "#FFFFFF",
  tooltipBorder: "#E5E7EB",
  tooltipText: "#111827",
  pieBorder: "#FFFFFF"
};
var DARK_TOKENS = {
  theme: "dark",
  palette: [
    "#60A5FA",
    // blue
    "#34D399",
    // emerald
    "#FBBF24",
    // amber
    "#F87171",
    // rose-red
    "#A78BFA",
    // violet
    "#22D3EE",
    // cyan
    "#F472B6",
    // pink
    "#94A3B8"
    // slate
  ],
  backgroundColor: "transparent",
  textPrimary: "#F3F4F6",
  textSecondary: "#9CA3AF",
  axisLine: "#374151",
  splitLine: "#1F2937",
  tooltipBg: "#1F2937",
  tooltipBorder: "#374151",
  tooltipText: "#F9FAFB",
  pieBorder: "#111827"
};
function getChartThemeTokens(theme = "light") {
  return theme === "dark" ? DARK_TOKENS : LIGHT_TOKENS;
}

// src/schema/compile.ts
function resolveChartType(specType, override) {
  if (override && CHART_TYPES.includes(override)) {
    return override;
  }
  return specType;
}
function buildCategoryLabels(spec) {
  const maxPoints = spec.series.reduce((max, s) => Math.max(max, s.data.length), 0);
  const provided = spec.xAxis ?? [];
  const labels = [];
  for (let i = 0; i < maxPoints; i += 1) {
    labels.push(provided[i] ?? `#${i + 1}`);
  }
  return labels;
}
function buildPieData(spec) {
  if (spec.series.length === 1) {
    const only = spec.series[0];
    const labels = buildCategoryLabels(spec);
    return only.data.map((value, idx) => ({
      name: labels[idx] ?? `#${idx + 1}`,
      value
    }));
  }
  return spec.series.map((s) => ({
    name: s.name,
    value: Number(s.data.reduce((sum, n) => sum + n, 0).toFixed(6))
  }));
}
function buildBaseOption(spec, theme, includeTitle) {
  const tokens = getChartThemeTokens(theme);
  const option = {
    backgroundColor: tokens.backgroundColor,
    color: [...tokens.palette],
    animation: true,
    animationDuration: 350,
    textStyle: {
      color: tokens.textPrimary,
      fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Hiragino Sans GB", sans-serif'
    }
  };
  if (includeTitle && (spec.title || spec.subtitle)) {
    option.title = {
      text: spec.title ?? "",
      subtext: spec.subtitle ?? "",
      left: 12,
      top: 8,
      textStyle: {
        color: tokens.textPrimary,
        fontSize: 15,
        fontWeight: 600
      },
      subtextStyle: {
        color: tokens.textSecondary,
        fontSize: 12
      }
    };
  }
  return option;
}
function compileChartSpec(spec, options = {}) {
  const theme = options.theme === "dark" ? "dark" : "light";
  const includeTitle = options.includeTitle === true;
  const chartType = resolveChartType(spec.type, options.typeOverride);
  const tokens = getChartThemeTokens(theme);
  const base = buildBaseOption(spec, theme, includeTitle);
  const titleTopOffset = includeTitle && (spec.title || spec.subtitle) ? 44 : 0;
  if (chartType === "pie") {
    const pieData = buildPieData(spec);
    return {
      ...base,
      tooltip: {
        trigger: "item",
        renderMode: "richText",
        backgroundColor: tokens.tooltipBg,
        borderColor: tokens.tooltipBorder,
        borderWidth: 1,
        textStyle: {
          color: tokens.tooltipText,
          fontSize: 12
        },
        formatter: spec.unit ? `{b}: {c} ${spec.unit} ({d}%)` : "{b}: {c} ({d}%)"
      },
      legend: {
        show: true,
        bottom: 8,
        left: "center",
        icon: "circle",
        itemWidth: 8,
        itemHeight: 8,
        itemGap: 14,
        textStyle: {
          color: tokens.textSecondary,
          fontSize: 12
        }
      },
      series: [
        {
          name: spec.series.length === 1 ? spec.series[0].name : spec.title ?? "Total",
          type: "pie",
          radius: ["42%", "70%"],
          center: ["50%", includeTitle ? "52%" : "46%"],
          padAngle: 2,
          avoidLabelOverlap: true,
          itemStyle: {
            borderRadius: 6,
            borderColor: tokens.pieBorder,
            borderWidth: 2
          },
          label: {
            show: true,
            color: tokens.textSecondary,
            fontSize: 12,
            formatter: "{b}: {d}%"
          },
          labelLine: {
            length: 10,
            length2: 8,
            lineStyle: { color: tokens.axisLine }
          },
          data: pieData
        }
      ]
    };
  }
  const categories = buildCategoryLabels(spec);
  const showLegend = spec.series.length > 1;
  const isStacked = spec.stacked === true && (chartType === "bar" || chartType === "area");
  const compiledSeries = spec.series.map((s) => {
    if (chartType === "bar") {
      return {
        name: s.name,
        type: "bar",
        data: [...s.data],
        ...isStacked ? { stack: "total" } : {},
        barMaxWidth: 36,
        itemStyle: {
          borderRadius: isStacked ? [3, 3, 0, 0] : [6, 6, 0, 0]
        },
        emphasis: {
          focus: "series"
        }
      };
    }
    const isArea = chartType === "area";
    return {
      name: s.name,
      type: "line",
      data: [...s.data],
      ...isStacked ? { stack: "total" } : {},
      smooth: 0.25,
      showSymbol: s.data.length <= 1,
      symbol: "circle",
      symbolSize: 6,
      lineStyle: {
        width: 2.5
      },
      ...isArea ? { areaStyle: { opacity: 0.22 } } : {},
      emphasis: {
        focus: "series"
      }
    };
  });
  return {
    ...base,
    tooltip: {
      trigger: "axis",
      renderMode: "richText",
      axisPointer: {
        type: chartType === "bar" ? "shadow" : "line",
        lineStyle: { color: tokens.axisLine, type: "dashed" }
      },
      backgroundColor: tokens.tooltipBg,
      borderColor: tokens.tooltipBorder,
      borderWidth: 1,
      textStyle: {
        color: tokens.tooltipText,
        fontSize: 12
      }
    },
    legend: {
      show: showLegend,
      top: 8 + titleTopOffset,
      left: "center",
      icon: "circle",
      itemWidth: 8,
      itemHeight: 8,
      itemGap: 16,
      textStyle: {
        color: tokens.textSecondary,
        fontSize: 12
      }
    },
    grid: {
      left: 16,
      right: 20,
      top: (showLegend ? 44 : 24) + titleTopOffset + (spec.unit ? 12 : 0),
      bottom: 16,
      containLabel: true
    },
    xAxis: {
      type: "category",
      boundaryGap: chartType === "bar",
      data: categories,
      axisLine: {
        lineStyle: { color: tokens.axisLine }
      },
      axisTick: { show: false },
      axisLabel: {
        color: tokens.textSecondary,
        fontSize: 12,
        margin: 10
      }
    },
    yAxis: {
      type: "value",
      name: spec.unit ?? "",
      nameTextStyle: {
        color: tokens.textSecondary,
        fontSize: 11,
        padding: [0, 0, 4, 0]
      },
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        color: tokens.textSecondary,
        fontSize: 12
      },
      splitLine: {
        lineStyle: {
          color: tokens.splitLine,
          type: "dashed"
        }
      }
    },
    series: compiledSeries
  };
}

// src/schema/table.ts
var VALID_CHART_TYPE_SET = new Set(CHART_TYPES);
var TIME_LABEL_PATTERNS = [
  /^\d{4}(?:[-/.年]\d{1,2}(?:[-/.月]\d{1,2}日?)?)?$/,
  /^Q[1-4](?:\s*\d{2,4})?$/i,
  /^第?[1-4一二三四]季度$/,
  /^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?:\s*\d{2,4})?$/i,
  /^(?:1[0-2]|[1-9])月$/,
  /^(?:周|星期)[一二三四五六日天]$/,
  /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/i,
  /^(?:Day|Week|Step|Epoch|Iter|Phase|V)\s*\d+$/i
];
var PIE_HEADER_PATTERN = /(占比|份额|比例|比重|分布|share|ratio|percent|proportion)/i;
function parseTableNumber(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const isPercent = trimmed.endsWith("%");
  let cleaned = isPercent ? trimmed.slice(0, -1).trim() : trimmed;
  cleaned = cleaned.replace(/^([+-]?)\s*[¥$€£￥]\s*/, "$1");
  cleaned = cleaned.replace(/,/g, "");
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) {
    return null;
  }
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  return { value, isPercent };
}
function extractHeaderUnit(header) {
  const trimmed = header.trim();
  const match = trimmed.match(/^(.*?)\s*[（(]([^()（）]{1,16})[)）]\s*$/);
  if (!match) return { name: trimmed };
  const name = match[1].trim();
  const unit = match[2].trim();
  if (!name || !unit) return { name: trimmed };
  return { name, unit };
}
function inferChartType(xAxis, series, unit, numericHeaders) {
  if (series.length === 1) {
    const data = series[0].data;
    const allNonNegative = data.every((n) => n >= 0);
    const total = data.reduce((sum, n) => sum + n, 0);
    const looksPercentSum = unit === "%" && total >= 95 && total <= 105;
    const looksPieHeader = PIE_HEADER_PATTERN.test(numericHeaders[0] ?? "");
    if (allNonNegative && total > 0 && data.length >= 2 && data.length <= 10 && (looksPercentSum || looksPieHeader)) {
      return "pie";
    }
  }
  if (xAxis.length >= 4) {
    const timeMatches = xAxis.filter((label) => TIME_LABEL_PATTERNS.some((re) => re.test(label.trim()))).length;
    if (timeMatches >= Math.ceil(xAxis.length * 0.75)) {
      return "line";
    }
  }
  return "bar";
}
function parseTableGridToChartSpec(headers, rows, options = {}) {
  const minRows = Math.max(1, Math.floor(options.minRows ?? 1));
  if (headers.length < 2 || rows.length < minRows) return null;
  const colCount = headers.length;
  const candidateCols = [];
  for (let col = 1; col < colCount; col++) {
    const rawHeader = (headers[col] ?? "").trim();
    if (!rawHeader) continue;
    let nonEmptyCount = 0;
    let validCount = 0;
    let percentCount = 0;
    for (const row of rows) {
      const cell = (row[col] ?? "").trim();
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
  const xAxis = [];
  const seriesData = candidateCols.map(() => []);
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const parsedValues = [];
    let rowValid = true;
    for (const col of candidateCols) {
      const parsed = parseTableNumber(row[col.index] ?? "");
      if (!parsed) {
        rowValid = false;
        break;
      }
      parsedValues.push(parsed.value);
    }
    if (!rowValid) continue;
    const category = (row[0] ?? "").trim() || `#${xAxis.length + 1}`;
    xAxis.push(category);
    for (let s = 0; s < candidateCols.length; s++) {
      seriesData[s].push(parsedValues[s]);
    }
  }
  if (xAxis.length < minRows) return null;
  const series = candidateCols.map((col, idx) => ({
    name: col.name,
    data: seriesData[idx]
  }));
  let sharedUnit;
  const units = candidateCols.map((c) => c.unit).filter((u) => Boolean(u));
  if (units.length === candidateCols.length && new Set(units).size === 1) {
    sharedUnit = units[0];
  } else if (candidateCols.every((c) => c.percentCount === c.validCount && c.validCount > 0)) {
    sharedUnit = "%";
  }
  const inferredType = options.type && VALID_CHART_TYPE_SET.has(options.type) ? options.type : inferChartType(
    xAxis,
    series,
    sharedUnit,
    candidateCols.map((c) => c.rawHeader)
  );
  const candidate = {
    type: inferredType,
    xAxis,
    series
  };
  if (options.title?.trim()) {
    candidate.title = options.title.trim();
  }
  if (sharedUnit) {
    candidate.unit = sharedUnit;
  }
  return sanitizeChartSpec(candidate);
}
function splitMarkdownRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) trimmed = trimmed.slice(0, -1);
  const cells = [];
  let current = "";
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === "\\" && trimmed[i + 1] === "|") {
      current += "|";
      i++;
    } else if (ch === "|") {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}
function isSeparatorRow(line, expectedCols) {
  if (!line.includes("-")) return false;
  const cells = splitMarkdownRow(line);
  if (cells.length < 2 || expectedCols >= 2 && cells.length !== expectedCols) return false;
  return cells.every((cell) => /^:?-{2,}:?$/.test(cell));
}
function parseMarkdownTableToChartSpec(markdown, options = {}) {
  if (typeof markdown !== "string" || !markdown.includes("|")) return null;
  const lines = markdown.split(/\r?\n/);
  let headingTitle;
  for (let i = 0; i < lines.length - 1; i++) {
    const rawLine = lines[i].trim();
    if (!rawLine) continue;
    const headingMatch = rawLine.match(/^#{1,6}\s+(.+?)\s*#*$/);
    if (headingMatch) {
      headingTitle = headingMatch[1].trim();
      continue;
    }
    if (!rawLine.includes("|")) continue;
    const headers = splitMarkdownRow(rawLine);
    if (headers.length < 2) continue;
    const sepLine = lines[i + 1].trim();
    if (!isSeparatorRow(sepLine, headers.length)) continue;
    const rows = [];
    for (let j = i + 2; j < lines.length; j++) {
      const rowLine = lines[j].trim();
      if (!rowLine || !rowLine.includes("|")) break;
      const cells = splitMarkdownRow(rowLine);
      if (cells.length < 2) break;
      rows.push(cells);
    }
    const spec = parseTableGridToChartSpec(headers, rows, {
      ...options,
      title: options.title ?? headingTitle
    });
    if (spec) return spec;
  }
  return null;
}

// src/schema/flow.ts
var FLOW_DIRECTIONS = ["LR", "TB"];
var FLOW_NODE_KINDS = ["start", "process", "decision", "highlight", "end"];
var FLOW_SPEC_LIMITS = {
  /** 最多节点数(超出截断)。 */
  maxNodes: 20,
  /** 最多连线数(超出截断)。 */
  maxEdges: 40,
  /** 最多分步讲解步数(超出截断)。 */
  maxSteps: 16,
  /** 标题、节点名、边标签等短文本最大长度。 */
  maxStringLength: 120,
  /** 节点详解与分步解说最大长度。 */
  maxDetailLength: 400
};
var FlowSpecParseError = class extends Error {
  stage;
  constructor(stage, message) {
    super(message);
    this.name = "FlowSpecParseError";
    this.stage = stage;
  }
};
var VALID_DIRECTIONS = new Set(FLOW_DIRECTIONS);
var VALID_KINDS = new Set(FLOW_NODE_KINDS);
function isPlainObject2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function cleanString(value, maxLen = FLOW_SPEC_LIMITS.maxStringLength) {
  if (typeof value !== "string") return void 0;
  const trimmed = value.trim();
  if (!trimmed) return void 0;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}
function edgeKey(from, to) {
  return `${from}->${to}`;
}
function sanitizeFlowSpec(input) {
  if (!isPlainObject2(input)) {
    throw new FlowSpecParseError("schema", "FlowSpec must be a JSON object");
  }
  if (!Array.isArray(input.nodes) || input.nodes.length === 0) {
    throw new FlowSpecParseError("schema", "FlowSpec.nodes must be a non-empty array");
  }
  const nodes = [];
  const seenIds = /* @__PURE__ */ new Set();
  for (const rawNode of input.nodes) {
    if (nodes.length >= FLOW_SPEC_LIMITS.maxNodes) break;
    if (!isPlainObject2(rawNode)) continue;
    const id = cleanString(rawNode.id, 64);
    if (!id || seenIds.has(id)) continue;
    const label = cleanString(rawNode.label) ?? id;
    seenIds.add(id);
    const rawKind = typeof rawNode.kind === "string" ? rawNode.kind.trim().toLowerCase() : "";
    const kind = VALID_KINDS.has(rawKind) ? rawKind : "process";
    const node = { id, label, kind };
    const summary = cleanString(rawNode.summary);
    if (summary) node.summary = summary;
    const detail = cleanString(rawNode.detail, FLOW_SPEC_LIMITS.maxDetailLength);
    if (detail) node.detail = detail;
    nodes.push(node);
  }
  if (nodes.length < 2) {
    throw new FlowSpecParseError("schema", "FlowSpec.nodes must contain at least 2 valid unique nodes");
  }
  const edges = [];
  const seenEdges = /* @__PURE__ */ new Set();
  if (Array.isArray(input.edges)) {
    for (const rawEdge of input.edges) {
      if (edges.length >= FLOW_SPEC_LIMITS.maxEdges) break;
      if (!isPlainObject2(rawEdge)) continue;
      const from = cleanString(rawEdge.from, 64);
      const to = cleanString(rawEdge.to, 64);
      if (!from || !to || from === to) continue;
      if (!seenIds.has(from) || !seenIds.has(to)) continue;
      const key = edgeKey(from, to);
      if (seenEdges.has(key)) continue;
      seenEdges.add(key);
      const edge = { from, to };
      const label = cleanString(rawEdge.label, 48);
      if (label) edge.label = label;
      edges.push(edge);
    }
  }
  let steps;
  if (Array.isArray(input.steps)) {
    const cleanedSteps = [];
    for (const rawStep of input.steps) {
      if (cleanedSteps.length >= FLOW_SPEC_LIMITS.maxSteps) break;
      if (!isPlainObject2(rawStep)) continue;
      const title2 = cleanString(rawStep.title);
      const description = cleanString(rawStep.description, FLOW_SPEC_LIMITS.maxDetailLength);
      if (!title2 || !description) continue;
      const stepNodes = [];
      const seenStepNodes = /* @__PURE__ */ new Set();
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
      const step = { title: title2, description, nodes: stepNodes };
      if (Array.isArray(rawStep.edges)) {
        const stepEdges = [];
        const seenStepEdges = /* @__PURE__ */ new Set();
        for (const rawStepEdge of rawStep.edges) {
          let normalized;
          if (typeof rawStepEdge === "string") {
            const parts = rawStepEdge.split("->");
            if (parts.length === 2) {
              const from = cleanString(parts[0], 64);
              const to = cleanString(parts[1], 64);
              if (from && to) normalized = edgeKey(from, to);
            }
          } else if (isPlainObject2(rawStepEdge)) {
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
  const rawDirection = typeof input.direction === "string" ? input.direction.trim().toUpperCase() : "";
  const direction = VALID_DIRECTIONS.has(rawDirection) ? rawDirection : nodes.length <= 5 ? "LR" : "TB";
  const spec = {
    direction,
    nodes,
    edges
  };
  const title = cleanString(input.title);
  if (title) spec.title = title;
  const subtitle = cleanString(input.subtitle);
  if (subtitle) spec.subtitle = subtitle;
  if (steps) spec.steps = steps;
  return spec;
}
function parseFlowSpec(source) {
  if (typeof source !== "string" || !source.trim()) {
    return { ok: false, error: new FlowSpecParseError("json", "Empty flow source") };
  }
  let parsed;
  try {
    parsed = JSON.parse(source);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid JSON";
    return { ok: false, error: new FlowSpecParseError("json", message) };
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
      error: new FlowSpecParseError("schema", err instanceof Error ? err.message : "Invalid flow spec")
    };
  }
}
function buildFlowWalkthrough(spec) {
  if (spec.steps && spec.steps.length > 0) {
    return spec.steps;
  }
  return spec.nodes.map((node, index) => {
    const outgoing = spec.edges.filter((edge) => edge.from === node.id).map((edge) => edgeKey(edge.from, edge.to));
    const description = node.detail ?? node.summary ?? (outgoing.length > 0 ? `\u5F53\u524D\u5904\u4E8E\u300C${node.label}\u300D\u9636\u6BB5\uFF0C\u968F\u540E\u6D41\u5411\u4E0B\u4E00\u73AF\u8282\u3002` : `\u5230\u8FBE\u300C${node.label}\u300D\u9636\u6BB5\u3002`);
    return {
      title: `${index + 1}. ${node.label}`,
      description,
      nodes: [node.id],
      edges: outgoing.length > 0 ? outgoing : void 0
    };
  });
}

// src/schema/flowLayout.ts
var NODE_WIDTH = 176;
var NODE_HEIGHT = 64;
var PADDING_X = 32;
var PADDING_Y = 32;
var LR_GAP_X = 86;
var LR_GAP_Y = 30;
var TB_GAP_X = 40;
var TB_GAP_Y = 64;
function layoutFlowSpec(spec, directionOverride) {
  const direction = directionOverride ?? spec.direction;
  const nodeIndex = /* @__PURE__ */ new Map();
  spec.nodes.forEach((node, idx) => nodeIndex.set(node.id, idx));
  const outgoing = /* @__PURE__ */ new Map();
  const incoming = /* @__PURE__ */ new Map();
  const inDegree = /* @__PURE__ */ new Map();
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
  const layerMap = /* @__PURE__ */ new Map();
  const visited = /* @__PURE__ */ new Set();
  const queue = [];
  for (const node of spec.nodes) {
    if ((inDegree.get(node.id) ?? 0) === 0) {
      queue.push(node.id);
      layerMap.set(node.id, 0);
    }
  }
  if (queue.length === 0 && spec.nodes.length > 0) {
    queue.push(spec.nodes[0].id);
    layerMap.set(spec.nodes[0].id, 0);
  }
  const remainingInDegree = new Map(inDegree);
  while (visited.size < spec.nodes.length) {
    if (queue.length === 0) {
      let pick;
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
      const parentLayers = (incoming.get(pick.id) ?? []).filter((pid) => visited.has(pid)).map((pid) => (layerMap.get(pid) ?? 0) + 1);
      layerMap.set(pick.id, parentLayers.length > 0 ? Math.max(...parentLayers) : 0);
      queue.push(pick.id);
    }
    const current = queue.shift();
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
  const maxLayer = Math.max(0, ...layerMap.values());
  const layers = Array.from({ length: maxLayer + 1 }, () => []);
  for (const node of spec.nodes) {
    const layer = layerMap.get(node.id) ?? 0;
    layers[layer].push(node);
  }
  const orderInLayer = /* @__PURE__ */ new Map();
  layers[0].forEach((node, idx) => orderInLayer.set(node.id, idx));
  for (let l = 1; l < layers.length; l += 1) {
    layers[l].sort((a, b) => {
      const avgParent = (id) => {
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
  const hasBackEdge = spec.edges.some(
    (edge) => (layerMap.get(edge.to) ?? 0) <= (layerMap.get(edge.from) ?? 0)
  );
  const hasSkipEdge = spec.edges.some(
    (edge) => (layerMap.get(edge.to) ?? 0) > (layerMap.get(edge.from) ?? 0) + 1
  );
  const backEdgeMargin = hasBackEdge ? 48 : 0;
  const skipEdgeMargin = hasSkipEdge ? 46 : 0;
  const maxLayerCount = Math.max(1, ...layers.map((layer) => layer.length));
  const positionedMap = /* @__PURE__ */ new Map();
  const positionedNodes = [];
  let width;
  let height;
  if (direction === "LR") {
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
        const placed = {
          node,
          layer: layerIdx,
          order: orderIdx,
          x,
          y,
          width: NODE_WIDTH,
          height: NODE_HEIGHT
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
        const placed = {
          node,
          layer: layerIdx,
          order: orderIdx,
          x,
          y,
          width: NODE_WIDTH,
          height: NODE_HEIGHT
        };
        positionedMap.set(node.id, placed);
        positionedNodes.push(placed);
      });
    });
  }
  const positionedEdges = [];
  for (const edge of spec.edges) {
    const src = positionedMap.get(edge.from);
    const dst = positionedMap.get(edge.to);
    if (!src || !dst) continue;
    const isBackEdge = dst.layer <= src.layer;
    const isSkipEdge = dst.layer > src.layer + 1;
    let path;
    let labelX;
    let labelY;
    if (direction === "LR") {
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
      labelY
    });
  }
  return {
    direction,
    width,
    height,
    nodes: positionedNodes,
    edges: positionedEdges
  };
}
function getFlowVisualTokens(theme) {
  const base = getChartThemeTokens(theme);
  const isDark = theme === "dark";
  return {
    canvasBg: isDark ? "#111827" : "#FFFFFF",
    nodeFill: isDark ? "#1F2937" : "#FFFFFF",
    nodeBorder: isDark ? "#374151" : "#D1D5DB",
    textPrimary: base.textPrimary,
    textSecondary: base.textSecondary,
    edgeStroke: isDark ? "#6B7280" : "#94A3B8",
    edgeActive: base.palette[0],
    edgeLabelBg: isDark ? "#111827" : "#F8FAFC",
    kindAccent: {
      start: {
        accent: base.palette[1],
        softBg: isDark ? "rgba(52, 211, 153, 0.14)" : "rgba(16, 185, 129, 0.08)",
        badge: "\u8D77\u70B9"
      },
      process: {
        accent: base.palette[0],
        softBg: isDark ? "rgba(96, 165, 250, 0.12)" : "rgba(37, 99, 235, 0.06)",
        badge: "\u6B65\u9AA4"
      },
      decision: {
        accent: base.palette[2],
        softBg: isDark ? "rgba(251, 191, 36, 0.14)" : "rgba(245, 158, 11, 0.09)",
        badge: "\u5224\u65AD"
      },
      highlight: {
        accent: base.palette[4],
        softBg: isDark ? "rgba(167, 139, 250, 0.16)" : "rgba(139, 92, 246, 0.09)",
        badge: "\u6838\u5FC3"
      },
      end: {
        accent: base.palette[3],
        softBg: isDark ? "rgba(248, 113, 113, 0.14)" : "rgba(239, 68, 68, 0.08)",
        badge: "\u7ED3\u679C"
      }
    }
  };
}
function escapeXml(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function truncateText(text, maxChars) {
  return text.length > maxChars ? `${text.slice(0, maxChars - 1)}\u2026` : text;
}
function renderFlowToSvgString(spec, options = {}) {
  const theme = options.theme ?? "light";
  const layout = layoutFlowSpec(spec, options.direction);
  const tokens = getFlowVisualTokens(theme);
  const titleOffset = options.includeTitle && (spec.title || spec.subtitle) ? 44 : 0;
  const totalWidth = layout.width;
  const totalHeight = layout.height + titleOffset;
  const markerId = `flow-arrow-${theme}`;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${totalHeight}" viewBox="0 0 ${totalWidth} ${totalHeight}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'PingFang SC', 'Microsoft YaHei', sans-serif">`,
    `<rect x="0" y="0" width="${totalWidth}" height="${totalHeight}" fill="${tokens.canvasBg}" rx="12"/>`,
    `<defs><marker id="${markerId}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="${tokens.edgeStroke}"/></marker></defs>`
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
    const dash = item.isBackEdge ? ' stroke-dasharray="5 4"' : "";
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
    const rx = item.node.kind === "start" || item.node.kind === "end" ? 24 : 10;
    const label = truncateText(item.node.label, 18);
    const summary = item.node.summary ? truncateText(item.node.summary, 22) : "";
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
  parts.push("</g></svg>");
  return parts.join("");
}

// src/schema/index.ts
var CHART_TYPES = ["bar", "line", "area", "pie"];
var CHART_SPEC_LIMITS = {
  /** 最多系列数(超出截断)。 */
  maxSeries: 24,
  /** 每系列最多数据点数(超出截断)。 */
  maxDataPoints: 2400,
  /** title / subtitle / unit / name 等字符串字段最大长度(超出截断)。 */
  maxStringLength: 200
};
export {
  CHART_SPEC_LIMITS,
  CHART_THEMES,
  CHART_TYPES,
  ChartSpecParseError,
  FLOW_DIRECTIONS,
  FLOW_NODE_KINDS,
  FLOW_SPEC_LIMITS,
  FlowSpecParseError,
  buildFlowWalkthrough,
  compileChartSpec,
  edgeKey,
  getChartThemeTokens,
  getFlowVisualTokens,
  layoutFlowSpec,
  parseChartSpec,
  parseFlowSpec,
  parseMarkdownTableToChartSpec,
  parseTableGridToChartSpec,
  parseTableNumber,
  renderFlowToSvgString,
  sanitizeChartSpec,
  sanitizeFlowSpec
};
//# sourceMappingURL=index.js.map
