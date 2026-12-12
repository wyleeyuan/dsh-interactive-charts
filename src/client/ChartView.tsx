import { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TitleComponent, TooltipComponent } from 'echarts/components';
import { LegacyGridContainLabel } from 'echarts/features';
import { CanvasRenderer } from 'echarts/renderers';
import type { EChartsType } from 'echarts/core';
import { compileChartSpec } from '../schema/index.js';
import type { ChartSpec, ChartTheme, ChartType } from '../schema/index.js';

// 按需注册:仅包含 compileChartSpec 产出的 Option 所需的图表与组件(bar / line / pie)。
// LegacyGridContainLabel:compile.ts 使用 `grid.containLabel`,在 v6 中需显式注册该特性,
// 否则每次 setOption 都会打印弃用告警(图表仍可渲染)。
echarts.use([
  BarChart,
  LineChart,
  PieChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
  LegacyGridContainLabel,
  CanvasRenderer,
]);

export interface ChartViewProps {
  /** 已经过 `parseChartSpec` 清洗的 spec。 */
  spec: ChartSpec;
  theme: ChartTheme;
  /** 覆盖 spec.type(Step 5 本地切换图表类型用)。 */
  typeOverride?: ChartType;
  /** 实例就绪/销毁回调，供外层工具栏导出 PNG 使用。 */
  onChartReady?: (chart: EChartsType | null) => void;
}

function describeError(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/**
 * 把 ChartSpec 渲染为交互式 ECharts 图表。
 *
 * - 生命周期:`init` → `setOption` → (ResizeObserver) `resize` → 卸载时 `dispose`
 * - spec / theme / typeOverride 变化时以 `notMerge` 重新应用整份配置
 * - `init` / `setOption` / `resize` 任一抛错都就地降级为占位,不影响外层卡片;
 *   出错时隐藏画布容器,避免占位与画布重叠。
 */
export function ChartView({ spec, theme, typeOverride, onChartReady }: ChartViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<EChartsType | null>(null);
  const onChartReadyRef = useRef(onChartReady);
  onChartReadyRef.current = onChartReady;
  const [error, setError] = useState<string | null>(null);

  // 创建与销毁:仅挂载一次。
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let chart: EChartsType | null = null;
    try {
      // StrictMode 双调用或同一 DOM 复用时,先复用已有实例以免重复 init 抛错。
      chart = echarts.getInstanceByDom(container) ?? echarts.init(container, undefined, { renderer: 'canvas' });
      chartRef.current = chart;
      onChartReadyRef.current?.(chart);
    } catch (cause) {
      setError(`图表初始化失败: ${describeError(cause)}`);
      return undefined;
    }

    // ResizeObserver 在 observe 后会立即回调一次,因此首帧即使容器尺寸为 0 也会在拿到尺寸后重绘。
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        if (container.clientWidth === 0 || container.clientHeight === 0) return;
        try {
          chart?.resize();
        } catch (cause) {
          setError(`图表尺寸调整失败: ${describeError(cause)}`);
        }
      });
      observer.observe(container);
    }

    return () => {
      observer?.disconnect();
      onChartReadyRef.current?.(null);
      chart?.dispose();
      chartRef.current = null;
    };
  }, []);

  // 应用配置:spec / theme / typeOverride 任一变化都整份重设。
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    try {
      chart.setOption(compileChartSpec(spec, { theme, typeOverride }), { notMerge: true });
      setError(null);
    } catch (cause) {
      setError(`图表渲染失败: ${describeError(cause)}`);
    }
  }, [spec, theme, typeOverride]);

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <div
        ref={containerRef}
        data-dsh-interactive-charts="canvas"
        style={{ width: '100%', height: '100%', display: error ? 'none' : 'block' }}
      />
      {error ? (
        <div
          data-dsh-interactive-charts="error"
          role="img"
          aria-label="Chart rendering failed"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '13px',
            opacity: 0.7,
          }}
        >
          {error}
        </div>
      ) : null}
    </div>
  );
}
