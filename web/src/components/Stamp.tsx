import type { Label } from "../types";

const TEXT: Record<Label, { word: string; icon: string }> = {
  worth_a_look: { word: "Worth a look", icon: "✓" },
  caution: { word: "Careful", icon: "!" },
  nixed: { word: "Nixed", icon: "✕" },
};

export const LABEL_WORD = (l: Label) => TEXT[l].word;

/** Verdicts always carry a word and an icon, never colour alone. */
export function Stamp({ label, size = "md" }: { label: Label; size?: "md" | "lg" }) {
  const t = TEXT[label];
  return (
    <span className={`stamp stamp--${label} stamp--${size}`}>
      <span className="stamp-icon" aria-hidden>{t.icon}</span>
      {t.word}
    </span>
  );
}
