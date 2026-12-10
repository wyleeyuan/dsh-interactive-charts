export type ChartType = 'bar' | 'line' | 'area' | 'pie';

export interface ChartSeries {
  name: string;
  data: number[];
}

export interface ChartSpec {
  type: ChartType;
  title?: string;
  subtitle?: string;
  xAxis?: string[];
  unit?: string;
  stacked?: boolean;
  series: ChartSeries[];
}
