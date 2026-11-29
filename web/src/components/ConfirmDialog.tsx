import { useEffect, useRef, type ReactNode } from "react";
import "./ConfirmDialog.css";

/**
 * A small confirm box on the native <dialog>: focus moves in and is trapped, Escape and the backdrop cancel,
 * and focus returns to whatever opened it. `tone="warn"` makes the confirm button the red one.
 */
export function ConfirmDialog({ open, title, children, confirm, cancel = "Cancel", tone = "info", busy = false, onConfirm, onCancel }: {
  open: boolean; title: string; children: ReactNode; confirm: string; cancel?: string; tone?: "info" | "warn"; busy?: boolean;
  onConfirm: () => void; onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`confirm confirm--${tone}`}
      aria-labelledby="confirm-title"
      onCancel={(e) => {
        e.preventDefault(); // Escape: let React state close it
        if (!busy) onCancel();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) onCancel(); // a click on the backdrop
      }}
    >
      <div className="confirm-body">
        <h2 id="confirm-title">{title}</h2>
        <div className="confirm-text">{children}</div>
        <div className="confirm-actions">
          <button type="button" className="btn btn--small btn--quiet" onClick={onCancel} disabled={busy}>{cancel}</button>
          <button type="button" className={`btn btn--small${tone === "warn" ? " btn--warn" : ""}`} onClick={onConfirm} disabled={busy} autoFocus={tone === "info"}>
            {busy ? "Saving…" : confirm}
          </button>
        </div>
      </div>
    </dialog>
  );
}
