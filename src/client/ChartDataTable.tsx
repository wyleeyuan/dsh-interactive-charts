import type { CSSProperties } from 'react';
import type { ChartSpec } from '../schema/index.js';

export interface ChartDataTableProps {
  spec: ChartSpec;
}

const tableWrapperStyle: CSSProperties = {
  overflowX: 'auto',
  maxHeight: '320px',
  overflowY: 'auto',
  border: '1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.2))',
  borderRadius: '8px',
};

const tableStyle: CSSProperties = {
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: '12px',
  lineHeight: 1.5,
};

const headerCellStyle: CSSProperties = {
  padding: '8px 12px',
  textAlign: 'left',
  fontWeight: 600,
  borderBottom: '1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.25))',
  background: 'var(--dsw-alias-bg-subtle, rgba(128, 128, 128, 0.08))',
  whiteSpace: 'nowrap',
};

const cellStyle: CSSProperties = {
  padding: '7px 12px',
  borderBottom: '1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.12))',
  whiteSpace: 'nowrap',
};

const numericCellStyle: CSSProperties = {
  ...cellStyle,
  textAlign: 'right',
  fontVariantNumeric: 'tabular-nums',
};

export function ChartDataTable({ spec }: ChartDataTableProps) {
  const rowCount = spec.series.reduce((max, s) => Math.max(max, s.data.length), 0);
  const categories = spec.xAxis ?? [];
  const unitSuffix = spec.unit ? ` (${spec.unit})` : '';

  return (
    <div data-dsh-interactive-charts="data-table" style={tableWrapperStyle}>
      <table style={tableStyle}>
        <thead>
          <tr>
            <th style={headerCellStyle}>类目</th>
            {spec.series.map((s, idx) => (
              <th key={`${s.name}-${idx}`} style={{ ...headerCellStyle, textAlign: 'right' }}>
                {`${s.name}${unitSuffix}`}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rowCount }, (_, rowIdx) => {
            const label = categories[rowIdx] ?? `#${rowIdx + 1}`;
            return (
              <tr key={rowIdx}>
                <td style={cellStyle}>{label}</td>
                {spec.series.map((s, seriesIdx) => {
                  const value = s.data[rowIdx];
                  return (
                    <td key={`${seriesIdx}-${rowIdx}`} style={numericCellStyle}>
                      {value !== undefined ? String(value) : '—'}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
