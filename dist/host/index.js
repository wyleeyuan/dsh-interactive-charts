// src/schema/table.ts
var VALID_CHART_TYPE_SET = new Set(CHART_TYPES);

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
var VALID_DIRECTIONS = new Set(FLOW_DIRECTIONS);
var VALID_KINDS = new Set(FLOW_NODE_KINDS);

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

// src/host/prompt.ts
var FENCE_LANG = "chart";
var FLOW_FENCE_LANG = "flow";
var CHART_EXAMPLE = {
  type: "bar",
  title: "Quarterly revenue",
  subtitle: "FY 2026",
  xAxis: ["Q1", "Q2", "Q3", "Q4"],
  unit: "M USD",
  series: [
    { name: "Cloud", data: [12, 18, 22, 29] },
    { name: "Enterprise", data: [8, 11, 14, 17] }
  ]
};
var FLOW_EXAMPLE = {
  title: "HTTP Cache Lookup",
  subtitle: "Browser to Origin",
  direction: "LR",
  nodes: [
    { id: "req", label: "Request", summary: "Browser fetches URL", detail: "The browser checks whether a fresh response is already cached locally.", kind: "start" },
    { id: "check", label: "Fresh Cache?", summary: "Check Cache-Control", detail: "Validates max-age and ETag headers before sending a network request.", kind: "decision" },
    { id: "hit", label: "Cache Hit", summary: "Instant return", detail: "Serves the response directly from local memory or disk without hitting the network.", kind: "end" },
    { id: "origin", label: "Origin Server", summary: "Fetch & store", detail: "Contacts the origin server, receives the payload, and updates the local cache.", kind: "highlight" }
  ],
  edges: [
    { from: "req", to: "check" },
    { from: "check", to: "hit", label: "Hit" },
    { from: "check", to: "origin", label: "Miss" }
  ],
  steps: [
    { title: "Check local cache", description: "Every request first checks local cache freshness rules.", nodes: ["req", "check"] },
    { title: "Serve or fetch origin", description: "A fresh hit returns immediately; a miss fetches from origin and caches the result.", nodes: ["check", "hit", "origin"] }
  ]
};
function fence(lang, content) {
  return "```" + lang + "\n" + content + "\n```";
}
function buildChartGuidance() {
  const types = CHART_TYPES.join(" | ");
  const { maxSeries, maxDataPoints, maxStringLength } = CHART_SPEC_LIMITS;
  const example = JSON.stringify(CHART_EXAMPLE);
  const flowDirections = FLOW_DIRECTIONS.join(" | ");
  const flowKinds = FLOW_NODE_KINDS.join(" | ");
  const flowExample = JSON.stringify(FLOW_EXAMPLE);
  return [
    "## Interactive charts",
    "",
    `When a reply presents comparable numbers, a trend over ordered categories, or a share of a whole, and a chart makes the data clearly easier to read than a table or a list, render it as a single \`${FENCE_LANG}\` fenced code block. The block is drawn as an interactive chart in the UI.`,
    "",
    "A chart earns its place only when there is enough data for a pattern to be visible: at least four data points in every series. Fewer than that is faster to read as a sentence or a small table.",
    "",
    "Do not use it for code, configuration, a single number, a short list of up to three values, or data a reader would rather look up in a table. If the user only asks to list, write out, or give the numbers, do that: listing is not a request for a chart. Do not add a table that repeats the same data next to the chart.",
    "",
    "### Format",
    "",
    "The block body is exactly one JSON object, with no comments and no markdown around it.",
    "",
    `- \`type\` (required): one of ${types}. Lowercase only; any other value is rejected.`,
    `- \`series\` (required): 1 to ${maxSeries} items, each \`{ "name": string, "data": number[] }\`.`,
    `- \`title\`, \`subtitle\` (optional): short strings shown above the chart.`,
    `- \`xAxis\` (optional): category labels, one per data point, as an array of strings.`,
    `- \`unit\` (optional): the unit of the values, shown on the value axis and in tooltips.`,
    `- \`stacked\` (optional): \`true\` to stack \`bar\` or \`area\` series.`,
    "",
    "### Rules that break the chart if broken",
    "",
    `- Every value in \`data\` must be a JSON number. Never write \`null\`, \`NaN\`, \`Infinity\`, or a quoted number: a bad value is silently removed, which shifts every later point under the wrong label.`,
    `- Every \`xAxis\` entry must be a string, including years (\`"2024"\`, not \`2024\`). Non-string entries are dropped, and the remaining labels shift left. If any label is dropped the chart no longer matches the data.`,
    `- \`xAxis\` needs one label per data point. Missing labels show as placeholders like \`#3\`.`,
    `- Strings are limited to ${maxStringLength} characters and \`data\` to ${maxDataPoints} numbers per series.`,
    "- Styling fields (`color`, `tooltip`, `grid`, `animation`, and so on) are ignored. Do not add them.",
    "",
    "### Choosing the type",
    "",
    "- `bar`: compare a few categories. Also the safe choice when values can be negative.",
    "- `line`: change over an ordered sequence such as time.",
    "- `area`: a trend where the volume matters. Use `stacked` only when every value is non-negative.",
    '- `pie`: parts of one whole. Use it only when every value is positive and there are at most about 6 slices: a negative value is removed from the pie without warning, all-zero data draws a full ring labelled 0%, and many slices crowd the labels. Merge small slices into one named "Other".',
    "- Keep series to 8 or fewer so every series has its own colour.",
    "- Put series of very different magnitudes in separate charts; on a shared axis the small one looks flat.",
    "- Keep `xAxis` labels short. Long labels are thinned, so most categories end up unlabelled.",
    "",
    "### Language",
    "",
    "Write `title`, `subtitle`, series names, and `xAxis` labels in the language the user is writing in.",
    "",
    "### Example",
    "",
    fence(FENCE_LANG, example),
    "",
    `If the data is not suitable for any of the four types, use a table instead of a \`${FENCE_LANG}\` block.`,
    "",
    "## Interactive concept flowcharts",
    "",
    `When explaining a multi-step process, system architecture, algorithm pipeline, or concept relationship where a visual flow is clearly easier to follow than plain text, render it as a single \`${FLOW_FENCE_LANG}\` fenced code block. Users can click any node to inspect its explanation and step through the diagram one stage at a time.`,
    "",
    `Use \`${FENCE_LANG}\` for numeric data comparisons and \`${FLOW_FENCE_LANG}\` for conceptual processes or architectures.`,
    "",
    "### Flow format",
    "",
    "The block body is exactly one JSON object, with no comments and no markdown around it.",
    "",
    `- \`nodes\` (required): 2 to ${FLOW_SPEC_LIMITS.maxNodes} items, each \`{ "id": string, "label": string, "summary"?: string, "detail"?: string, "kind"?: ${flowKinds} }\`. Keep \`label\` short and put richer explanations in \`detail\`.`,
    `- \`edges\` (optional): up to ${FLOW_SPEC_LIMITS.maxEdges} items, each \`{ "from": string, "to": string, "label"?: string }\` referencing valid node \`id\`s.`,
    `- \`steps\` (optional): up to ${FLOW_SPEC_LIMITS.maxSteps} walkthrough stages, each \`{ "title": string, "description": string, "nodes": string[], "edges"?: string[] }\`, to guide step-by-step highlighting (format optional \`edges\` entries as \`"from->to"\`).`,
    `- \`direction\` (optional): ${flowDirections}. Omit to auto-select based on node count.`,
    "- `title`, `subtitle` (optional): short headings in the language the user is writing in.",
    `- Keep complex processes concise: summarize into at most ${FLOW_SPEC_LIMITS.maxNodes} nodes rather than letting extra nodes get truncated, and always give every node both \`id\` and \`label\`.`,
    "",
    "### Flow example",
    "",
    fence(FLOW_FENCE_LANG, flowExample)
  ].join("\n");
}
var CHART_GUIDANCE = buildChartGuidance();

// src/host/index.ts
var name = "dsh-interactive-charts";
var inject = ["systemPrompt"];
var PROMPT_SECTION_NAME = "plugin:dsh-interactive-charts:guidance";
var PROMPT_SECTION_ORDER = 8e3;
function apply(ctx) {
  if (!ctx?.systemPrompt || typeof ctx.systemPrompt.section !== "function") return;
  ctx.systemPrompt.section({
    name: PROMPT_SECTION_NAME,
    order: PROMPT_SECTION_ORDER,
    text: CHART_GUIDANCE,
    interpolate: false
  });
}
export {
  PROMPT_SECTION_NAME,
  PROMPT_SECTION_ORDER,
  apply,
  inject,
  name
};
//# sourceMappingURL=index.js.map
