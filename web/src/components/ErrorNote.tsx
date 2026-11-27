import type { ReactNode } from "react";

/**
 * How Nix says something went wrong: a red-tinted sticker with a tilted "!" badge on its corner.
 * `title` says what failed, `children` says why and what to do; `onRetry` adds a "Try again" button,
 * and `actions` adds any other buttons or links. Announced to screen readers.
 */
export function ErrorNote({ title, children, onRetry, actions, compact = false }: {
  title?: string;
  children?: ReactNode;
  onRetry?: () => void;
  actions?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={`err${compact ? " err--compact" : ""}`} role="alert">
      <span className="err-badge" aria-hidden>!</span>
      <div className="err-body">
        {title && <p className="err-title">{title}</p>}
        {children && <div className="err-text">{children}</div>}
        {(onRetry || actions) && (
          <div className="err-actions">
            {onRetry && <button type="button" className="btn btn--small err-retry" onClick={onRetry}>Try again</button>}
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}
