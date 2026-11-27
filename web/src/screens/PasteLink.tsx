import { useEffect, useRef, useState, type FormEvent } from "react";
import { useStatus } from "../lib/status";
import { ApiError, checkLink } from "../api";
import { PackGate } from "../components/PackGate";
import type { FeedItem, Pack } from "../types";
import { Verdict } from "./ListingDetail";
import { Mascot } from "../components/Mascot";
import "./PasteLink.css";
import { ErrorNote } from "../components/ErrorNote";

export function PasteLink() {
  return <PackGate>{(pack) => <Checker pack={pack} />}</PackGate>;
}

function Checker({ pack }: { pack: Pack }) {
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [withText, setWithText] = useState(false);
  // With no listing sources set up, Nix can't open pages, so start on pasting the text instead of a link that will fail.
  const status = useStatus();
  const cantOpenPages = status?.sources === 0;
  useEffect(() => {
    if (cantOpenPages) setWithText(true);
  }, [cantOpenPages]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; cantRead: boolean } | null>(null);
  const [result, setResult] = useState<FeedItem | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const ready = withText ? text.trim().length > 0 : url.trim().length > 0;

  async function check(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await checkLink({ url: url.trim() || undefined, text: withText ? text.trim() : undefined, city: pack.id });
      setResult(r);
      requestAnimationFrame(() => resultRef.current?.focus());
    } catch (err) {
      const cantRead = err instanceof ApiError && err.code === "cant_read";
      setError({ message: (err as Error).message, cantRead });
    } finally {
      setBusy(false);
    }
  }

  function switchToText() {
    setWithText(true);
    setError(null);
    requestAnimationFrame(() => textRef.current?.focus());
  }

  return (
    <div className="split">
      <div className="split-lead stack-lg">
      <header className="page-head">
        <h1>Check a link</h1>
        <p>Got a listing from a friend or a group chat? Paste it and Nix checks it now.</p>
      </header>

      {cantOpenPages && (
        <p className="note note--info">Nix can't open listing pages yet, so paste the listing's text below. Adding the link is optional.</p>
      )}

      <form className="paste-form" onSubmit={check}>
        <div className="field">
          <label htmlFor="url" className="field-label">{withText ? "Listing link (optional)" : "Listing link"}</label>
          <input id="url" className="input paste-url" type="url" inputMode="url" autoComplete="off" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} required={!withText} />
        </div>

        {withText ? (
          <div className="field">
            <label htmlFor="text" className="field-label">Listing text</label>
            <p className="field-hint">Copy everything from the listing: title, price, description and contact. Nix reads it as text only.</p>
            <textarea ref={textRef} id="text" className="textarea" rows={7} maxLength={8000} value={text} onChange={(e) => setText(e.target.value)} />
          </div>
        ) : (
          <button type="button" className="linkish" onClick={switchToText}>No link, or it won't open? Paste the text instead.</button>
        )}

        <button className="btn btn--block" disabled={!ready || busy}>{busy ? "Checking…" : "Check it"}</button>
      </form>

      <div aria-live="polite">
        {busy && <p className="muted">Checking the price, the wording and whether it's posted elsewhere…</p>}
        {error && (
          <ErrorNote
            title={error.cantRead ? "Nix couldn't open that page" : "That check didn't go through"}
            actions={error.cantRead && !withText && <button type="button" className="btn btn--small" onClick={switchToText}>Paste the text instead</button>}
          >
            {error.message}
          </ErrorNote>
        )}
      </div>

      </div>

      <div className="split-main">
        {result ? (
          <div ref={resultRef} tabIndex={-1} className="paste-result">
            <Verdict item={result} pack={pack} showBack={false} />
          </div>
        ) : (
          <div className="paste-waiting">
            <div className="waiting-top">
              <Mascot size={104} />
              <p className="speech">Paste one in. I'll stamp it.</p>
            </div>
            <ul className="waiting-list">
              <li>Is the price far below similar homes nearby?</li>
              <li>Do they want money before you've seen it?</li>
              <li>Is the same listing posted elsewhere under another number?</li>
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
