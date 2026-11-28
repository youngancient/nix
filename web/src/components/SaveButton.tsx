import { useEffect, useState } from "react";
import { setSaved } from "../api";
import { IconHeart } from "./Icons";
import "./SaveButton.css";

/** ♡ a listing. Flips at once, and flips back with a short note if the server says no. */
export function SaveButton({ id, saved, onChange, big = false }: { id: string; saved: boolean; onChange?: (saved: boolean) => void; big?: boolean }) {
  const [on, setOn] = useState(saved);
  const [failed, setFailed] = useState(false);
  useEffect(() => setOn(saved), [saved]);

  async function toggle() {
    const next = !on;
    setOn(next);
    setFailed(false);
    try {
      await setSaved(id, next);
      onChange?.(next);
    } catch {
      setOn(!next);
      setFailed(true);
    }
  }

  return (
    <button
      type="button"
      className={`save-btn${on ? " save-btn--on" : ""}${big ? " save-btn--big" : ""}`}
      aria-pressed={on}
      aria-label={on ? "Saved. Tap to remove from Saved" : "Save this listing"}
      title={failed ? "Couldn't save that. Try again." : on ? "Saved" : "Save"}
      onClick={toggle}
    >
      <IconHeart filled={on} />
      {big && <span>{on ? "Saved" : "Save"}</span>}
    </button>
  );
}
