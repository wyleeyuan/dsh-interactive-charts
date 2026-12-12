import { useEffect, type CSSProperties, type ReactNode } from 'react';

export interface ChartFullscreenModalProps {
  open: boolean;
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

const dialogStyle: CSSProperties = {
  width: 'min(1040px, 94vw)',
  maxHeight: '90vh',
  display: 'flex',
  flexDirection: 'column',
  borderRadius: '14px',
  border: '1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.3))',
  background: 'var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-primary, #ffffff))',
  color: 'inherit',
  padding: '20px',
  boxShadow: '0 20px 50px rgba(0, 0, 0, 0.28)',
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

  return (
    <div
      data-dsh-interactive-charts="fullscreen-modal"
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
