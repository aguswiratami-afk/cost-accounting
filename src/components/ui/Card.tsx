import type { ReactNode } from 'react';

export interface SurfacePanelProps {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  density?: 'comfortable' | 'compact';
}

/**
 * Single-elevation structural surface with hairline border (no nested card shadows or left accent bars).
 */
export function SurfacePanel({
  title,
  subtitle,
  action,
  children,
  className = '',
  density = 'comfortable',
}: SurfacePanelProps) {
  const spacing = density === 'compact'
    ? { header: 'gap-3 px-4 py-3', body: 'p-4' }
    : { header: 'gap-4 px-5 py-4', body: 'p-5' };

  return (
    <section
      className={`rounded-lg bg-surface border border-subtle ${className}`}
    >
      {(title || subtitle || action) && (
        <div className={`flex flex-wrap items-start justify-between border-b border-subtle ${spacing.header}`}>
          <div className="min-w-0">
            {title && (
              <h2 className="text-sm font-semibold text-ink-primary tracking-tight">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="text-xs text-ink-secondary mt-0.5">{subtitle}</p>
            )}
          </div>
          {action && <div className="w-full min-w-0 shrink-0 sm:w-auto">{action}</div>}
        </div>
      )}
      <div className={spacing.body}>{children}</div>
    </section>
  );
}
