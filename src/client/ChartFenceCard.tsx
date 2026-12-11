import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { parseChartSpec } from '../schema/index.js';
import { ChartView } from './ChartView.js';
import { injectGlobalStyles } from './styles.js';
import { useChartTheme } from './useChartTheme.js';

export interface FenceLayerProps {
  lang: string;
  code: string;
  streaming: boolean;
  children?: ReactNode;
}

/** 图表区高度:折线/柱状需要足够的纵向空间,饼图在此高度下也不拥挤。 */
const CHART_HEIGHT = 320;

/**
 * 围栏层的根元素不设外边距:宿主的围栏块盒已经负责它与相邻块的间距,
 * 层再加 margin 会造成双重间距(dsh `dsh-client-ui-chat` README「fence layer」约定)。
 */
const cardStyle: CSSProperties = {
  border: '1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.25))',
  borderRadius: '12px',
  padding: '16px',
};

const headerStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '12px',
  marginBottom: '12px',
};

const sourceToggleStyle: CSSProperties = {
  border: '1px solid var(--dsw-alias-border-l4, rgba(128, 128, 128, 0.35))',
  borderRadius: '8px',
  padding: '4px 10px',
  fontSize: '12px',
  background: 'transparent',
  color: 'inherit',
  cursor: 'pointer',
};

/** 流式阶段的骨架占位;纯 CSS 动画,不依赖主题服务(此时还未解析出任何内容)。 */
function ChartSkeleton() {
  return (
    <div aria-hidden="true" style={{ padding: '4px 0' }}>
      <div style={{ height: 16, width: '38%', marginBottom: 16, ...skeletonBlockStyle }} />
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 180 }}>
        {[38, 62, 50, 84, 70, 56].map((height, index) => (
          <div
            key={index}
            style={{
              flex: 1,
              height: `${height}%`,
              borderRadius: 6,
              ...skeletonBlockStyle,
              // 交错延迟,形成扫过效果
              animationDelay: `${index * 120}ms`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

const skeletonBlockStyle: CSSProperties = {
  background: 'var(--dsw-alias-bg-skeleton, rgba(128, 128, 128, 0.18))',
  animation: 'dsh-interactive-charts-pulse 1.4s ease-in-out infinite',
};

export function ChartFenceCard({ code, streaming, children }: FenceLayerProps): ReactNode {
  const [showSource, setShowSource] = useState(false);
  const theme = useChartTheme();
  // 骨架屏动画依赖 @keyframes,挂载后注入一次(幂等;放在 effect 里避免渲染期副作用)。
  useEffect(() => injectGlobalStyles(), []);
  // 流式期间 code 不完整,不解析;闭合后再校验(失败则降级回源码)。
  const parseResult = useMemo(() => (streaming ? null : parseChartSpec(code)), [code, streaming]);

  if (streaming) {
    return (
      <div data-dsh-interactive-charts="streaming" style={{ ...cardStyle, fontSize: '13px' }}>
        <ChartSkeleton />
        <div style={{ opacity: 0.72 }}>正在生成图表…</div>
      </div>
    );
  }

  // 解析失败:无损降级回默认代码块。
  if (!parseResult || !parseResult.ok) {
    return children ?? null;
  }

  const { spec } = parseResult;

  return (
    <div data-dsh-interactive-charts="ready" style={cardStyle}>
      <div style={headerStyle}>
        <div style={{ minWidth: 0 }}>
          {spec.title || spec.subtitle ? (
            <>
              <div style={{ fontWeight: 600, fontSize: '14px' }}>{spec.title}</div>
              {spec.subtitle ? (
                <div style={{ fontSize: '12px', opacity: 0.72 }}>{spec.subtitle}</div>
              ) : null}
            </>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => setShowSource((prev) => !prev)}
          style={sourceToggleStyle}
          aria-pressed={showSource}
        >
          {showSource ? '查看图表' : '查看源码'}
        </button>
      </div>

      {showSource ? (
        (children ?? <pre style={{ margin: 0, overflowX: 'auto', fontSize: '12px' }}>{code}</pre>)
      ) : (
        <div style={{ height: CHART_HEIGHT }}>
          <ChartView spec={spec} theme={theme} />
        </div>
      )}
    </div>
  );
}
