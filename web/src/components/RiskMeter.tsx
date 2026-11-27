import { NIXED_AT, WORTH_A_LOOK_BELOW } from "../lib/signals";
import "./RiskMeter.css";

/** Scam probability on a scale split into Nix's three verdict bands, with a marker at the score. */
export function RiskMeter({ probability }: { probability: number }) {
  const pct = Math.round(Math.min(1, Math.max(0, probability)) * 100);
  return (
    <div className="risk" role="img" aria-label={`${pct}% scam risk`}>
      <p className="risk-num"><span>{pct}%</span> scam risk</p>
      <div className="risk-track" aria-hidden>
        <span className="risk-band risk-band--good" style={{ width: `${WORTH_A_LOOK_BELOW * 100}%` }} />
        <span className="risk-band risk-band--caution" style={{ width: `${(NIXED_AT - WORTH_A_LOOK_BELOW) * 100}%` }} />
        <span className="risk-band risk-band--bad" style={{ width: `${(1 - NIXED_AT) * 100}%` }} />
        <span className="risk-marker" style={{ left: `${pct}%` }} />
      </div>
      <div className="risk-scale" aria-hidden>
        <span>Looks real</span>
        <span>Careful</span>
        <span>Nixed</span>
      </div>
    </div>
  );
}
