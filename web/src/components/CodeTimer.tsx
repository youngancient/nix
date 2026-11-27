import { useEffect, useState } from "react";

const R = 15;
const C = 2 * Math.PI * R;

/** A sticker-style countdown: a ring that drains and the time left. Calls onExpire once at zero. */
export function CodeTimer({ endsAt, total, onExpire }: { endsAt: number; total: number; onExpire: () => void }) {
  const [now, setNow] = useState(Date.now());
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));

  useEffect(() => {
    if (left === 0) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [endsAt, left === 0]);

  useEffect(() => {
    if (left === 0) onExpire();
  }, [left === 0]);

  const frac = left / total;
  const tone = left === 0 ? "over" : left <= 60 ? "low" : "ok";
  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, "0");

  return (
    <div className={`code-timer code-timer--${tone}`} role="timer" aria-label={left ? `Code expires in ${mm} minutes ${ss} seconds` : "Code expired"}>
      <svg viewBox="0 0 36 36" width="30" height="30" aria-hidden>
        <circle cx="18" cy="18" r={R} className="code-timer-track" />
        <circle cx="18" cy="18" r={R} className="code-timer-ring" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} transform="rotate(-90 18 18)" />
      </svg>
      <span className="code-timer-time" aria-hidden>{left ? `${mm}:${ss}` : "Expired"}</span>
    </div>
  );
}
