/**
 * Nix the owl: the night watcher that checks listings while you sleep.
 * Decorative, so hidden from screen readers.
 * `look` moves the pupils (each axis -1..1) so the landing page can make Nix follow the cursor.
 */
export function Mascot({ size = 72, mood = "suspicious", className, look }: { size?: number; mood?: "suspicious" | "happy"; className?: string; look?: { x: number; y: number } }) {
  const happy = mood === "happy";
  const lx = look ? look.x * 5 : happy ? 0 : 4;
  const ly = look ? look.y * 5 : 1;
  const line = { stroke: "#1C1548", strokeLinecap: "round", strokeLinejoin: "round", fill: "none" } as const;
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 120 120" aria-hidden focusable="false">
      {/* body with ear tufts */}
      <path
        d="M24 30 L16 8 L42 22 Q60 16 78 22 L104 8 L96 30 Q110 52 104 80 Q94 110 60 112 Q26 110 16 80 Q10 52 24 30z"
        fill="#5B2EFF" stroke="#1C1548" strokeWidth="5" strokeLinejoin="round"
      />
      {/* chest feathers */}
      <path d="M38 92q8 7 16 0M66 92q8 7 16 0M52 102q8 6 16 0" {...line} strokeWidth="3.5" opacity="0.5" />
      {/* eye rings and eyes */}
      <circle cx="42" cy="54" r="19" fill="#FFD23F" stroke="#1C1548" strokeWidth="4" />
      <circle cx="78" cy="54" r="19" fill="#FFD23F" stroke="#1C1548" strokeWidth="4" />
      <circle cx="42" cy="54" r="11" fill="#fff" stroke="#1C1548" strokeWidth="3.5" />
      <circle cx="78" cy="54" r="11" fill="#fff" stroke="#1C1548" strokeWidth="3.5" />
      <circle cx={42 + lx} cy={54 + ly} r="5.5" fill="#1C1548" />
      <circle cx={78 + lx} cy={54 + ly} r="5.5" fill="#1C1548" />
      {/* brows: one raised when suspicious, both arched when happy */}
      <path d={happy ? "M26 32q16-8 30 2" : "M26 36l30-4"} {...line} strokeWidth="5" />
      <path d={happy ? "M64 34q14-10 30-2" : "M64 30q16-10 32-2"} {...line} strokeWidth="5" />
      {/* beak */}
      <path d="M54 70 L66 70 L60 82z" fill="#FFD23F" stroke="#1C1548" strokeWidth="3.5" strokeLinejoin="round" />
    </svg>
  );
}
