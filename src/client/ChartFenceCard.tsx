import { useMemo, useState, type ReactNode } from 'react';
import type { ChartSpec } from '../schema/index.js';

export interface FenceLayerProps {
  lang: string;
  code: string;
  streaming: boolean;
  children?: ReactNode;
}

function tryParsePreviewSpec(code: string): ChartSpec | null {
  try {
    const parsed: unknown = JSON.parse(code);
    if (!parsed || typeof parsed !== 'object') return null;
    const candidate = parsed as Partial<ChartSpec>;
    if (
      typeof candidate.type !== 'string' ||
      !Array.isArray(candidate.series) ||
      candidate.series.length === 0
    ) {
      return null;
    }
    return candidate as ChartSpec;
  } catch {
    return null;
  }
}

export function ChartFenceCard({ code, streaming, children }: FenceLayerProps): ReactNode {
  const [showSource, setShowSource] = useState(false);
  const spec = useMemo(() => (streaming ? null : tryParsePreviewSpec(code)), [code, streaming]);

  if (streaming) {
    return (
      <div
        data-dsh-interactive-charts="streaming"
        style={{
          border: '1px solid rgba(128, 128, 128, 0.25)',
          borderRadius: '12px',
          padding: '16px',
          margin: '8px 0',
          fontSize: '13px',
          opacity: 0.85,
        }}
      >
        <div style={{ fontWeight: 600, marginBottom: '8px' }}>Interactive Chart</div>
        <div>正在生成图表规格…</div>
      </div>
    );
  }

  // Graceful fallback to default FenceCodeBlock when JSON is invalid or incomplete.
  if (!spec) {
    return children ?? null;
  }

  return (
    <div
      data-dsh-interactive-charts="ready"
      style={{
        border: '1px solid rgba(128, 128, 128, 0.25)',
        borderRadius: '12px',
        padding: '16px',
        margin: '8px 0',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          marginBottom: '12px',
        }}
      >
        <div>
          <div style={{ fontWeight: 600, fontSize: '14px' }}>
            {spec.title || 'Interactive Chart (PoC)'}
          </div>
          <div style={{ fontSize: '12px', opacity: 0.72 }}>
            类型: {spec.type} · 系列数: {spec.series.length}
            {spec.unit ? ` · 单位: ${spec.unit}` : ''}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowSource((prev) => !prev)}
          style={{
            border: '1px solid rgba(128, 128, 128, 0.35)',
            borderRadius: '8px',
            padding: '4px 10px',
            fontSize: '12px',
            background: 'transparent',
            color: 'inherit',
            cursor: 'pointer',
          }}
        >
          {showSource ? '查看卡片' : '查看源码'}
        </button>
      </div>

      {showSource ? (
        children ?? <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12px' }}>{code}</pre>
      ) : (
        <div style={{ fontSize: '13px', lineHeight: 1.6 }}>
          {spec.series.map((s) => (
            <div key={s.name}>
              <strong>{s.name}</strong>: {Array.isArray(s.data) ? s.data.join(', ') : ''}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
