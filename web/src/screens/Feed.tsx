import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getFeed, streamFeed } from "../api";
import { ListingCard } from "../components/ListingCard";
import { usePack } from "../lib/pack";
import { statusLine, useStatus } from "../lib/status";
import { useWide } from "../lib/useWide";
import { ListingDetail } from "./ListingDetail";
import type { FeedItem, Label } from "../types";
import "./Feed.css";
import { ErrorNote } from "../components/ErrorNote";

type Filter = "all" | Label;
const FILTERS: { id: Filter; word: string }[] = [
  { id: "all", word: "Everything" },
  { id: "worth_a_look", word: "Worth a look" },
  { id: "caution", word: "Careful" },
  { id: "nixed", word: "Nixed" },
];

export function Feed() {
  const { id } = useParams();
  const wide = useWide();
  // Phones: a listing gets the whole screen.
  if (id && !wide) return <ListingDetail id={id} />;
  return <FeedList selectedId={id} wide={wide} />;
}

function FeedList({ selectedId, wide }: { selectedId?: string; wide: boolean }) {
  const { search } = usePack();
  const status = useStatus();
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [attempt, setAttempt] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    setError(null);
    setPaused(false);
    const load = () => getFeed().then(setItems).catch((e: Error) => setError(e.message));
    load();
    return streamFeed(
      (i) => setItems((prev) => [i, ...(prev ?? []).filter((p) => p.listing.id !== i.listing.id)]),
      (live) => {
        setPaused(!live);
        if (live) load(); // back online: pick up anything that arrived while the connection was down
      },
    );
  }, [attempt]);

  const head = (
    <header className="page-head">
      <h1>Feed</h1>
      <p>Every listing Nix checked, newest first. New ones appear here as they're checked.</p>
      {paused && (
        <p className="live-paused" role="status">
          Live updates paused. Reconnecting…
        </p>
      )}
    </header>
  );

  if (error)
    return (
      <div className="stack-lg">
        {head}
        <ErrorNote title="The feed didn't load" onRetry={() => setAttempt((a) => a + 1)}>{error}</ErrorNote>
      </div>
    );
  if (!items) return <div className="stack-lg">{head}<p className="muted" aria-busy="true">Loading the feed…</p></div>;

  if (!items.length)
    return (
      <div className="stack-lg">
        {head}
        <div className="empty">
          {search ? (
            <>
              <h2>Nothing checked yet.</h2>
              <p>{statusLine(status).text} Listings land here as Nix finds them. Got a link from a friend? Check it now.</p>
              <Link to="/check" className="btn btn--small">Check a link</Link>
            </>
          ) : (
            <>
              <h2>Nothing to watch yet.</h2>
              <p>Tell Nix what you're looking for and it starts checking listings for you.</p>
              <Link to="/search" className="btn btn--small">Tell Nix</Link>
            </>
          )}
        </div>
      </div>
    );

  const count = (l: Label) => items.filter((i) => i.verdict.label === l).length;
  const shown = filter === "all" ? items : items.filter((i) => i.verdict.label === filter);
  const paneId = wide ? selectedId ?? shown[0]?.listing.id : undefined;

  return (
    <div className="stack-lg">
      {head}
      <p className="feed-tally">
        <span className="tally-n">{items.length}</span> checked. <span className="tally-n">{count("worth_a_look")}</span> worth a look,{" "}
        <span className="tally-n">{count("caution")}</span> careful, <span className="tally-n">{count("nixed")}</span> nixed.
      </p>
      <div className="chips chips--scroll" role="group" aria-label="Show">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" className="chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.word}</button>
        ))}
      </div>
      <div className="feed-split">
        <div className="feed-list" aria-live="polite">
          {shown.length ? shown.map((i) => <ListingCard key={i.listing.id} item={i} selected={i.listing.id === paneId} />) : <p className="muted">None here yet.</p>}
        </div>
        {paneId && (
          <aside className="feed-pane" aria-label="Selected listing">
            <ListingDetail key={paneId} id={paneId} inPane initial={items.find((i) => i.listing.id === paneId)} />
          </aside>
        )}
      </div>
    </div>
  );
}
