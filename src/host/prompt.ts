import { CHART_SPEC_LIMITS, CHART_TYPES } from '../schema/index.js';

/**
 * `chart` 代码块的提示词。
 *
 * 这段文本会进入系统提示词,对所有会话生效,所以:
 * - 保持精简,只在「图表明显比表格更清楚」时引导模型出图(保守触发);
 * - 只写会导致解析失败、或实测确认会画错/画得误导的约束,不罗列样式细节(前端已兜底);
 * - 不能包含连续的两个左花括号 `{{`:宿主的提示词插值只认它,且没有转义语法。
 *   注册时已设 `interpolate: false`,这里再由测试守一道。
 */

const FENCE_LANG = 'chart';

/** 给模型看的示例:一行 JSON,覆盖全部可选字段,不含 `{{`。 */
export const CHART_EXAMPLE = {
  type: 'bar',
  title: 'Quarterly revenue',
  subtitle: 'FY 2026',
  xAxis: ['Q1', 'Q2', 'Q3', 'Q4'],
  unit: 'M USD',
  series: [
    { name: 'Cloud', data: [12, 18, 22, 29] },
    { name: 'Enterprise', data: [8, 11, 14, 17] },
  ],
} as const;

function fence(content: string): string {
  return '```' + FENCE_LANG + '\n' + content + '\n```';
}

export function buildChartGuidance(): string {
  const types = CHART_TYPES.join(' | ');
  const { maxSeries, maxDataPoints, maxStringLength } = CHART_SPEC_LIMITS;
  const example = JSON.stringify(CHART_EXAMPLE);

  return [
    '## Interactive charts',
    '',
    `When a reply presents comparable numbers, a trend over ordered categories, or a share of a whole, and a chart makes the data clearly easier to read than a table or a list, render it as a single \`${FENCE_LANG}\` fenced code block. The block is drawn as an interactive chart in the UI.`,
    '',
    'Do not use it for code, configuration, a couple of isolated numbers, or data a reader would rather look up in a small table. Do not add a table that repeats the same data next to the chart.',
    '',
    '### Format',
    '',
    'The block body is exactly one JSON object, with no comments and no markdown around it.',
    '',
    `- \`type\` (required): one of ${types}. Lowercase only; any other value is rejected.`,
    `- \`series\` (required): 1 to ${maxSeries} items, each \`{ "name": string, "data": number[] }\`.`,
    `- \`title\`, \`subtitle\` (optional): short strings shown above the chart.`,
    `- \`xAxis\` (optional): category labels, one per data point, as an array of strings.`,
    `- \`unit\` (optional): the unit of the values, shown on the value axis and in tooltips.`,
    `- \`stacked\` (optional): \`true\` to stack \`bar\` or \`area\` series.`,
    '',
    '### Rules that break the chart if broken',
    '',
    `- Every value in \`data\` must be a JSON number. Never write \`null\`, \`NaN\`, \`Infinity\`, or a quoted number: a bad value is silently removed, which shifts every later point under the wrong label.`,
    `- Every \`xAxis\` entry must be a string, including years (\`"2024"\`, not \`2024\`). Non-string entries are dropped, and the remaining labels shift left. If any label is dropped the chart no longer matches the data.`,
    `- \`xAxis\` needs one label per data point. Missing labels show as placeholders like \`#3\`.`,
    `- Strings are limited to ${maxStringLength} characters and \`data\` to ${maxDataPoints} numbers per series.`,
    '- Styling fields (`color`, `tooltip`, `grid`, `animation`, and so on) are ignored. Do not add them.',
    '',
    '### Choosing the type',
    '',
    '- `bar`: compare a few categories. Also the safe choice when values can be negative.',
    '- `line`: change over an ordered sequence such as time.',
    '- `area`: a trend where the volume matters. Use `stacked` only when every value is non-negative.',
    '- `pie`: parts of one whole. Use it only when every value is positive and there are at most about 6 slices: a negative value is removed from the pie without warning, all-zero data draws a full ring labelled 0%, and many slices crowd the labels. Merge small slices into one named "Other".',
    '- Keep series to 8 or fewer so every series has its own colour.',
    '- Put series of very different magnitudes in separate charts; on a shared axis the small one looks flat.',
    '- Keep `xAxis` labels short. Long labels are thinned, so most categories end up unlabelled.',
    '',
    '### Language',
    '',
    'Write `title`, `subtitle`, series names, and `xAxis` labels in the language the user is writing in.',
    '',
    '### Example',
    '',
    fence(example),
    '',
    `If the data is not suitable for any of the four types, use a table instead of a \`${FENCE_LANG}\` block.`,
  ].join('\n');
}

/** 注册用的提示词文本。构建期常量,每次组装系统提示词时保持不变,利于前缀缓存命中。 */
export const CHART_GUIDANCE: string = buildChartGuidance();
