import { useEffect, useState } from "react";

/** A real checklist: ticks are remembered on this device, per list. */
export function Checklist({ items, storageKey }: { items: string[]; storageKey: string }) {
  const key = `nix:check:${storageKey}`;
  const [done, setDone] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "[]");
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(done));
    } catch {
      /* storage full or blocked: ticks just won't persist */
    }
  }, [key, done]);

  return (
    <ul className="checklist">
      {items.map((item) => {
        const on = done.includes(item);
        return (
          <li key={item}>
            <label className={on ? "is-done" : undefined}>
              <input type="checkbox" checked={on} onChange={() => setDone((d) => (on ? d.filter((x) => x !== item) : [...d, item]))} />
              <span>{item}</span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}
