import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getFeed, getStatus, streamFeed } from "../api";
import { ListingCard } from "../components/ListingCard";
import { usePack } from "../lib/pack";
import { statusLine, useStatus } from "../lib/status";
import { useWide } from "../lib/useWide";
import { ListingDetail } from "./ListingDetail";
import type { FeedItem, Label, Progress } from "../types";
import { NothingFound, WatchProgress } from "../components/WatchProgress";
import { SearchBar } from "../components/SearchBar";
import "./Feed.css";
import { ErrorNote } from "../components/ErrorNote";

type Filter = "all" | Label;
const FILTERS: { id: Filter; word: string }[] = [
  { id: "all", word: "Everything" },
  { id: "worth_a_look", word: "Worth a look" },
  { id: "caution", word: "Careful" },
  { id: "nixed", word: "Nixed" },
];

type View = "current" | "saved";

/** view=current: listings that fit the search Nix is watching now. view=saved: the ones the person hearted. */
export function Feed({ view = "current" }: { view?: View }) {
  const { id } = useParams();
  const wide = useWide();
  // Phones: a listing gets the whole screen.
  if (id && !wide) return <ListingDetail id={id} />;
  return <FeedList key={view} view={view} selectedId={id} wide={wide} />;
}

function FeedList({ view, selectedId, wide }: { view: View; selectedId?: string; wide: boolean }) {
  const { search } = usePack();
  const saved = view === "saved";
  // Reload when the search changes (switching to a kept search brings its listings straight back).
  const searchKey = search ? JSON.stringify(search) : "";
  const status = useStatus();
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [attempt, setAttempt] = useState(0);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  // The status call carries a run already under way (e.g. one started by saving a search just now).
  // Keep whichever progress is newer: the live stream or a status read.
  const newer = (p: Progress | null) => setProgress((cur) => (!p ? cur : !cur || Date.parse(p.at) >= Date.parse(cur.at) ? p : cur));
  useEffect(() => {
    if (status?.progress) newer(status.progress);
  }, [status]);

  useEffect(() => {
    setError(null);
    setPaused(false);
    const load = () => getFeed(view).then(setItems).catch((e: Error) => setError(e.message));
    load();
    if (saved) return; // nothing arrives live in Saved
    return streamFeed(
      (i) => setItems((prev) => [i, ...(prev ?? []).filter((p) => p.listing.id !== i.listing.id)]),
      (live) => {
        setPaused(!live);
        if (live) load(); // back online: pick up anything that arrived while the connection was down
      },
      newer,
    );
  }, [attempt, view, searchKey]);

  // Un-hearting in Saved takes it off the list; elsewhere it just updates the heart.
  const onSaved = (id: string, on: boolean) =>
    setItems((prev) => (prev ?? []).flatMap((i) => (i.listing.id !== id ? [i] : saved && !on ? [] : [{ ...i, saved: on }])));

  const head = (
    <header className="page-head">
      <h1>{saved ? "Saved" : "Feed"}</h1>
      <p>{saved ? "Listings you hearted. They stay here when you change your search." : "Listings that fit what you're looking for, newest first."}</p>
      {paused && (
        <p className="live-paused" role="status">
          Live updates paused. Reconnecting…
        </p>
      )}
    </header>
  );
  const running = !!progress && progress.state !== "done";
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => getStatus().then((st) => newer(st.progress)).catch(() => {}), 5_000);
    return () => clearInterval(t);
  }, [running]);
  // Fresh result of a finished run: the strip shows it (with suggestions), so the empty box stays quiet.
  const justDone = progress?.state === "done" && Date.now() - Date.parse(progress.at) < 10 * 60_000;
  const watch = progress && !saved ? <WatchProgress progress={progress} /> : null;
  const bar = saved ? null : <SearchBar />;
  // What the last finished run saw: live progress if we watched it end, else the stored run.
  const finished = progress?.state === "done" ? progress : status?.lastRun ? { seen: status.lastRun.seen, areas: search?.areas ?? [] } : null;

  if (error)
    return (
      <div className="stack-lg">
        {head}
        <ErrorNote title="The feed didn't load" onRetry={() => setAttempt((a) => a + 1)}>{error}</ErrorNote>
      </div>
    );
  if (!items) return <div className="stack-lg">{head}{bar}{watch}<p className="muted" aria-busy="true">Loading…</p></div>;

  if (!items.length && saved)
    return (
      <div className="stack-lg">
        {head}
        <div className="empty">
          <h2>Nothing saved yet.</h2>
          <p>Tap the heart on a listing you like. It stays here, even after you change your search.</p>
          <Link to="/feed" className="btn btn--small">Go to the feed</Link>
        </div>
      </div>
    );

  if (!items.length)
    return (
      <div className="stack-lg">
        {head}
        {bar}
        {watch}
        {!(search && justDone) && <div className="empty">
          {search && running ? (
            <>
              <h2>Your first listings are on the way.</h2>
              <p>Stay here: each one shows up the moment Nix has checked it.</p>
            </>
          ) : search && finished ? (
            <NothingFound seen={finished.seen} areas={finished.areas.length ? finished.areas : search.areas} />
          ) : search ? (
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
        </div>}
      </div>
    );

  const count = (l: Label) => items.filter((i) => i.verdict.label === l).length;
  const shown = filter === "all" ? items : items.filter((i) => i.verdict.label === filter);
  const paneId = wide ? selectedId ?? shown[0]?.listing.id : undefined;

  return (
    <div className="stack-lg">
      {head}
      {bar}
      {watch}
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
          {shown.length ? (
            shown.map((i) => <ListingCard key={i.listing.id} item={i} selected={i.listing.id === paneId} base={saved ? "/saved" : "/listing"} onSaved={(on) => onSaved(i.listing.id, on)} />)
          ) : (
            <p className="muted">None here yet.</p>
          )}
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
