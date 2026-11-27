import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { requestCity } from "../api";
import { usePack } from "../lib/pack";

/**
 * The city sticker. Opens a small card: pick from the cities Nix covers, or ask for the next one.
 * Honest about coverage, and turns "my city isn't here" into a request Nix keeps.
 */
export function CityPicker({ align = "start" }: { align?: "start" | "end" }) {
  const { packs, pack, setCity } = usePack();
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | { error: string }>("idle");
  const box = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (!pack) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setState("sending");
    try {
      await requestCity(ask.trim());
      setState("sent");
      setAsk("");
    } catch (err) {
      setState({ error: (err as Error).message });
    }
  }

  return (
    <div className={`city city--${align}`} ref={box}>
      <button type="button" className="city-pill city-pill--button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        {pack.name}
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>

      {open && (
        <div className="city-card" id={id} role="dialog" aria-label="Choose your city">
          <p className="city-title">Where Nix watches</p>
          <ul className="city-list">
            {packs.map((p) => (
              <li key={p.id}>
                <button type="button" className={`city-option${p.id === pack.id ? " city-option--on" : ""}`} aria-pressed={p.id === pack.id} onClick={() => { setCity(p.id); setOpen(false); }}>
                  {p.name}
                  {p.id === pack.id && <span className="city-tick" aria-hidden>✓</span>}
                </button>
              </li>
            ))}
          </ul>
          <hr className="city-rule" />
          {state === "sent" ? (
            <p className="city-thanks" role="status">Noted. Thanks for telling Nix where to go next.</p>
          ) : (
            <form className="city-ask" onSubmit={submit}>
              <label htmlFor={`${id}-ask`} className="city-ask-label">Not in {packs.length === 1 ? pack.name : "these cities"}? Tell Nix where to go next.</label>
              <div className="city-ask-row">
                <input id={`${id}-ask`} className="input input--small" placeholder="e.g. Nairobi" maxLength={60} value={ask} onChange={(e) => setAsk(e.target.value)} />
                <button className="btn btn--small" disabled={!ask.trim() || state === "sending"}>{state === "sending" ? "Sending…" : "Ask"}</button>
              </div>
              {typeof state === "object" && <p className="city-error" role="alert">{state.error}</p>}
            </form>
          )}
        </div>
      )}
    </div>
  );
}
