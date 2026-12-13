import type { CSSProperties } from 'react';
import type { ChartSpec, ChartTheme } from '../schema/index.js';

export interface ChartDataTableProps {
  spec: ChartSpec;
  theme?: ChartTheme;
}

function getTablePalette(theme: ChartTheme) {
  return theme === 'dark'
    ? {
        border: 'var(--dsw-alias-border-l3, rgba(241, 245, 249, 0.16))',
        rowBorder: 'var(--dsw-alias-border-l2, rgba(241, 245, 249, 0.09))',
        headerBg: 'var(--dsw-alias-bg-subtle, rgba(241, 245, 249, 0.07))',
        stripeBg: 'rgba(241, 245, 249, 0.03)',
        text: 'var(--dsw-alias-text-primary, #F3F4F6)',
      }
    : {
        border: 'var(--dsw-alias-border-l3, rgba(15, 23, 42, 0.14))',
        rowBorder: 'var(--dsw-alias-border-l2, rgba(15, 23, 42, 0.08))',
        headerBg: 'var(--dsw-alias-bg-subtle, rgba(15, 23, 42, 0.04))',
        stripeBg: 'rgba(15, 23, 42, 0.02)',
        text: 'var(--dsw-alias-text-primary, #111827)',
      };
}

export function ChartDataTable({ spec, theme = 'light' }: ChartDataTableProps) {
  const rowCount = spec.series.reduce((max, s) => Math.max(max, s.data.length), 0);
  const categories = spec.xAxis ?? [];
  const unitSuffix = spec.unit ? ` (${spec.unit})` : '';
  const palette = getTablePalette(theme);

  const tableWrapperStyle: CSSProperties = {
    overflowX: 'auto',
    maxHeight: '320px',
    overflowY: 'auto',
    border: `1px solid ${palette.border}`,
    borderRadius: '8px',
    color: palette.text,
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
    borderBottom: `1px solid ${palette.border}`,
    background: palette.headerBg,
    whiteSpace: 'nowrap',
  };

  const cellStyle: CSSProperties = {
    padding: '7px 12px',
    borderBottom: `1px solid ${palette.rowBorder}`,
    whiteSpace: 'nowrap',
  };

  const numericCellStyle: CSSProperties = {
    ...cellStyle,
    textAlign: 'right',
    fontVariantNumeric: 'tabular-nums',
  };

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
            const rowStyle: CSSProperties | undefined =
              rowIdx % 2 === 1 ? { background: palette.stripeBg } : undefined;
            return (
              <tr key={rowIdx} style={rowStyle}>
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
