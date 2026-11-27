import { useRef, useState } from "react";

/**
 * Six code boxes strung together like stickers on a strip. One real input sits on top
 * (invisible), so typing, pasting, phone autofill and screen readers all work as normal.
 */
const digits = (s: string) => s.replace(/[^0-9]/g, "").slice(0, 6);

export function CodeBoxes({ value, onChange, disabled, done }: { value: string; onChange: (v: string) => void; disabled?: boolean; done?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const active = Math.min(value.length, 5);
  return (
    <div className={`code-boxes${disabled ? " code-boxes--off" : ""}${done ? " code-boxes--done" : ""}`} onClick={() => input.current?.focus()}>
      <input
        ref={input}
        id="code"
        className="code-boxes-input"
        autoComplete="one-time-code"
        inputMode="numeric"
        pattern="[0-9]*"
        autoFocus
        required
        disabled={disabled || done}
        aria-label="6-digit code"
        value={value}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => onChange(digits(e.target.value))}
        onPaste={(e) => {
          // Pasted text often carries spaces, dashes or a line break ("482 913"); keep just the digits.
          e.preventDefault();
          onChange(digits(e.clipboardData.getData("text")));
        }}
      />
      {Array.from({ length: 6 }, (_, i) => (
        <span key={i} className="code-cell-wrap" aria-hidden>
          {i > 0 && <span className={`code-link${i <= value.length - 1 ? " code-link--on" : ""}`} />}
          <span className={`code-cell${value[i] ? " code-cell--filled" : ""}${focused && i === active && value.length < 6 ? " code-cell--active" : ""}`}>
            {value[i] ?? ""}
          </span>
        </span>
      ))}
    </div>
  );
}
