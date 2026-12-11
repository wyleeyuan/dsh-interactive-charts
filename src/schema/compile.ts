import { CHART_TYPES, type ChartSpec, type ChartType } from './index.js';
import { getChartThemeTokens, type ChartTheme } from './theme.js';

export interface CompileChartOptions {
  /** 主题模式，默认 'light'。 */
  theme?: ChartTheme;
  /** 前端本地切换图表类型时覆盖 spec.type（非法值自动回退 spec.type）。 */
  typeOverride?: ChartType;
  /** 是否在 ECharts option 内部包含 title（默认 false，推荐由外层卡片渲染标题）。 */
  includeTitle?: boolean;
}

/**
 * 编译产出的纯 JSON-serializable ECharts Option 对象。
 * 强制不包含任何函数回调或 HTML 字符串，可直接安全传给 `chart.setOption(...)`。
 */
export type CompiledEChartsOption = Record<string, unknown>;

function resolveChartType(specType: ChartType, override?: ChartType): ChartType {
  if (override && (CHART_TYPES as readonly string[]).includes(override)) {
    return override;
  }
  return specType;
}

function buildCategoryLabels(spec: ChartSpec): string[] {
  const maxPoints = spec.series.reduce((max, s) => Math.max(max, s.data.length), 0);
  const provided = spec.xAxis ?? [];
  const labels: string[] = [];
  for (let i = 0; i < maxPoints; i += 1) {
    labels.push(provided[i] ?? `#${i + 1}`);
  }
  return labels;
}

function buildPieData(spec: ChartSpec): Array<{ name: string; value: number }> {
  if (spec.series.length === 1) {
    const only = spec.series[0];
    const labels = buildCategoryLabels(spec);
    return only.data.map((value, idx) => ({
      name: labels[idx] ?? `#${idx + 1}`,
      value,
    }));
  }

  // 多系列切换到饼图时，按系列汇总总量展示占比
  return spec.series.map((s) => ({
    name: s.name,
    value: Number(s.data.reduce((sum, n) => sum + n, 0).toFixed(6)),
  }));
}

function buildBaseOption(
  spec: ChartSpec,
  theme: ChartTheme,
  includeTitle: boolean
): CompiledEChartsOption {
  const tokens = getChartThemeTokens(theme);
  const option: CompiledEChartsOption = {
    backgroundColor: tokens.backgroundColor,
    color: [...tokens.palette],
    animation: true,
    animationDuration: 350,
    textStyle: {
      color: tokens.textPrimary,
      fontFamily:
        'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Hiragino Sans GB", sans-serif',
    },
  };

  if (includeTitle && (spec.title || spec.subtitle)) {
    option.title = {
      text: spec.title ?? '',
      subtext: spec.subtitle ?? '',
      left: 12,
      top: 8,
      textStyle: {
        color: tokens.textPrimary,
        fontSize: 15,
        fontWeight: 600,
      },
      subtextStyle: {
        color: tokens.textSecondary,
        fontSize: 12,
      },
    };
  }

  return option;
}

/**
 * 将清洗后的 ChartSpec 编译为类 GPT 视觉风格的 ECharts Option（纯 JSON 安全输出）。
 */
export function compileChartSpec(
  spec: ChartSpec,
  options: CompileChartOptions = {}
): CompiledEChartsOption {
  const theme: ChartTheme = options.theme === 'dark' ? 'dark' : 'light';
  const includeTitle = options.includeTitle === true;
  const chartType = resolveChartType(spec.type, options.typeOverride);
  const tokens = getChartThemeTokens(theme);
  const base = buildBaseOption(spec, theme, includeTitle);

  const titleTopOffset = includeTitle && (spec.title || spec.subtitle) ? 44 : 0;

  if (chartType === 'pie') {
    const pieData = buildPieData(spec);
    return {
      ...base,
      tooltip: {
        trigger: 'item',
        renderMode: 'richText',
        backgroundColor: tokens.tooltipBg,
        borderColor: tokens.tooltipBorder,
        borderWidth: 1,
        textStyle: {
          color: tokens.tooltipText,
          fontSize: 12,
        },
        formatter: spec.unit ? `{b}: {c} ${spec.unit} ({d}%)` : '{b}: {c} ({d}%)',
      },
      legend: {
        show: true,
        bottom: 8,
        left: 'center',
        icon: 'circle',
        itemWidth: 8,
        itemHeight: 8,
        itemGap: 14,
        textStyle: {
          color: tokens.textSecondary,
          fontSize: 12,
        },
      },
      series: [
        {
          name: spec.series.length === 1 ? spec.series[0].name : (spec.title ?? 'Total'),
          type: 'pie',
          radius: ['42%', '70%'],
          center: ['50%', includeTitle ? '52%' : '46%'],
          padAngle: 2,
          avoidLabelOverlap: true,
          itemStyle: {
            borderRadius: 6,
            borderColor: tokens.pieBorder,
            borderWidth: 2,
          },
          label: {
            show: true,
            color: tokens.textSecondary,
            fontSize: 12,
            formatter: '{b}: {d}%',
          },
          labelLine: {
            length: 10,
            length2: 8,
            lineStyle: { color: tokens.axisLine },
          },
          data: pieData,
        },
      ],
    };
  }

  // 直角坐标系图表：bar / line / area
  const categories = buildCategoryLabels(spec);
  const showLegend = spec.series.length > 1;
  const isStacked = spec.stacked === true && (chartType === 'bar' || chartType === 'area');

  const compiledSeries = spec.series.map((s) => {
    if (chartType === 'bar') {
      return {
        name: s.name,
        type: 'bar',
        data: [...s.data],
        ...(isStacked ? { stack: 'total' } : {}),
        barMaxWidth: 36,
        itemStyle: {
          borderRadius: isStacked ? [3, 3, 0, 0] : [6, 6, 0, 0],
        },
        emphasis: {
          focus: 'series',
        },
      };
    }

    const isArea = chartType === 'area';
    return {
      name: s.name,
      type: 'line',
      data: [...s.data],
      ...(isStacked ? { stack: 'total' } : {}),
      smooth: 0.25,
      showSymbol: s.data.length <= 1,
      symbol: 'circle',
      symbolSize: 6,
      lineStyle: {
        width: 2.5,
      },
      ...(isArea ? { areaStyle: { opacity: 0.22 } } : {}),
      emphasis: {
        focus: 'series',
      },
    };
  });

  return {
    ...base,
    tooltip: {
      trigger: 'axis',
      renderMode: 'richText',
      axisPointer: {
        type: chartType === 'bar' ? 'shadow' : 'line',
        lineStyle: { color: tokens.axisLine, type: 'dashed' },
      },
      backgroundColor: tokens.tooltipBg,
      borderColor: tokens.tooltipBorder,
      borderWidth: 1,
      textStyle: {
        color: tokens.tooltipText,
        fontSize: 12,
      },
    },
    legend: {
      show: showLegend,
      top: 8 + titleTopOffset,
      left: 'center',
      icon: 'circle',
      itemWidth: 8,
      itemHeight: 8,
      itemGap: 16,
      textStyle: {
        color: tokens.textSecondary,
        fontSize: 12,
      },
    },
    grid: {
      left: 16,
      right: 20,
      top: (showLegend ? 44 : 24) + titleTopOffset + (spec.unit ? 12 : 0),
      bottom: 16,
      containLabel: true,
    },
    xAxis: {
      type: 'category',
      boundaryGap: chartType === 'bar',
      data: categories,
      axisLine: {
        lineStyle: { color: tokens.axisLine },
      },
      axisTick: { show: false },
      axisLabel: {
        color: tokens.textSecondary,
        fontSize: 12,
        margin: 10,
      },
    },
    yAxis: {
      type: 'value',
      name: spec.unit ?? '',
      nameTextStyle: {
        color: tokens.textSecondary,
        fontSize: 11,
        padding: [0, 0, 4, 0],
      },
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        color: tokens.textSecondary,
        fontSize: 12,
      },
      splitLine: {
        lineStyle: {
          color: tokens.splitLine,
          type: 'dashed',
        },
      },
    },
    series: compiledSeries,
  };
}
