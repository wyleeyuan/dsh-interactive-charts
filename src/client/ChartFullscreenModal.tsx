import { useEffect, type CSSProperties, type ReactNode } from 'react';
import type { ChartTheme } from '../schema/index.js';

export interface ChartFullscreenModalProps {
  open: boolean;
  theme?: ChartTheme;
  title?: string;
  subtitle?: string;
  toolbar: ReactNode;
  onClose: () => void;
  children: ReactNode;
}

const backdropStyle: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 9999,
  background: 'rgba(0, 0, 0, 0.56)',
  backdropFilter: 'blur(4px)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '24px',
};

const headerStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '12px',
  flexWrap: 'wrap',
  marginBottom: '14px',
};

export function ChartFullscreenModal({
  open,
  theme = 'light',
  title,
  subtitle,
  toolbar,
  onClose,
  children,
}: ChartFullscreenModalProps) {
  useEffect(() => {
    if (!open || typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return undefined;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isDark = theme === 'dark';
  const dialogStyle: CSSProperties = {
    width: 'min(1040px, 94vw)',
    maxHeight: '90vh',
    display: 'flex',
    flexDirection: 'column',
    borderRadius: '14px',
    border: isDark
      ? '1px solid var(--dsw-alias-border-l3, rgba(241, 245, 249, 0.16))'
      : '1px solid var(--dsw-alias-border-l3, rgba(15, 23, 42, 0.14))',
    background: isDark
      ? 'var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-primary, #111827))'
      : 'var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-primary, #FFFFFF))',
    color: isDark
      ? 'var(--dsw-alias-text-primary, #F3F4F6)'
      : 'var(--dsw-alias-text-primary, #111827)',
    padding: '20px',
    boxShadow: isDark ? '0 24px 56px rgba(0, 0, 0, 0.55)' : '0 20px 50px rgba(15, 23, 42, 0.22)',
  };

  return (
    <div
      data-dsh-interactive-charts="fullscreen-modal"
      data-theme={theme}
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Interactive Chart Fullscreen'}
      style={backdropStyle}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div style={dialogStyle}>
        <div style={headerStyle}>
          <div style={{ minWidth: 0 }}>
            {title ? <div style={{ fontWeight: 600, fontSize: '16px' }}>{title}</div> : null}
            {subtitle ? <div style={{ fontSize: '12px', opacity: 0.72 }}>{subtitle}</div> : null}
          </div>
          {toolbar}
        </div>
        <div style={{ flex: 1, minHeight: 'min(64vh, 560px)' }}>{children}</div>
      </div>
    </div>
  );
}
