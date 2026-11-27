/** Nix logo: the dot of the "i" is an eye glancing sideways. Nix is watching. */
/** `look` moves the pupil (each axis -1..1), so the eye can follow the cursor. */
export function Logo({ height = 40, tone = "light", tagline = false, look }: { height?: number; tone?: "light" | "dark"; tagline?: boolean; look?: { x: number; y: number } }) {
  const ink = tone === "dark" ? "#F3F0FF" : "#1C1548";
  return (
    <span className={`logo logo--${tone}`}>
      <svg height={height} viewBox="0 0 114 78" role="img" aria-label="Nix">
        <text x="2" y="74" fontSize="66" fill={ink} className="logo-text">n</text>
        <rect x="46" y="36" width="15" height="38" rx="7" fill={ink} />
        <ellipse cx="53.5" cy="16" rx="12.5" ry="12.5" fill="#fff" stroke={tone === "dark" ? "none" : "#1C1548"} strokeWidth="4" />
        <circle cx={look ? 53.5 + look.x * 6 : 58.5} cy={look ? 16 + look.y * 6 : 17} r="5.8" fill="#5B2EFF" />
        <text x="66" y="74" fontSize="66" fill={ink} className="logo-text">x</text>
      </svg>
      {tagline && <span className="logo-tag">checks it first</span>}
    </span>
  );
}
