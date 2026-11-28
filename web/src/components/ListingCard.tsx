import { Link } from "react-router-dom";
import { formatRent, sourceName, usePack } from "../lib/pack";
import { ago } from "../lib/time";
import type { FeedItem } from "../types";
import { SaveButton } from "./SaveButton";
import { Stamp } from "./Stamp";
import "./Stamp.css";
import "./ListingCard.css";

export function riskWords(p: number) {
  return `${Math.round(p * 100)}% scam risk`;
}

export function ListingCard({ item, selected = false, onSaved, base = "/listing" }: { item: FeedItem; selected?: boolean; onSaved?: (saved: boolean) => void; base?: string }) {
  const { pack } = usePack();
  const { listing: l, verdict: v } = item;
  const line = v.ping ?? v.reasons[0] ?? "No red flags found.";
  return (
    <article className={`ticket ticket--${v.label}${selected ? " ticket--selected" : ""}`}>
      <div className="ticket-top">
        <Stamp label={v.label} />
        <SaveButton id={l.id} saved={!!item.saved} onChange={onSaved} />
      </div>
      <h3 className="ticket-title">
        <Link to={`${base}/${encodeURIComponent(l.id)}`} className="ticket-link" aria-current={selected ? "true" : undefined}>{l.title || "Untitled listing"}</Link>
      </h3>
      <p className="ticket-price">{formatRent(pack, l.pricePerYear)}</p>
      <p className="ticket-line">{line}</p>
      <p className="ticket-foot small muted">From {sourceName(pack, l.source)}, {riskWords(v.probability)}{item.checkedAt && `, checked ${ago(item.checkedAt)}`}</p>
    </article>
  );
}
