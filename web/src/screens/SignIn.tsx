import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { ApiError, startSignIn, verifySignIn } from "../api";
import { CodeTimer } from "../components/CodeTimer";
import { CodeBoxes } from "../components/CodeBoxes";
import { Logo } from "../components/Logo";
import { Mascot } from "../components/Mascot";
import { useAuth } from "../lib/auth";
import { usePointerLook } from "../lib/usePointerLook";
import "./SignIn.css";
import { ErrorNote } from "../components/ErrorNote";

/** Matches the server's code lifetime (server/src/auth/auth.ts). */
const CODE_SECONDS = 10 * 60;
/** Wait before another code can be sent, so people don't burn through their hourly limit. */
const RESEND_SECONDS = 30;

export function SignIn() {
  const { auth, signedIn } = useAuth();
  const { ref: owl, look } = usePointerLook<HTMLDivElement>({ x: 0, y: 0 });
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const [endsAt, setEndsAt] = useState(0);
  const [expired, setExpired] = useState(false);
  const [welcome, setWelcome] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const resendIn = Math.max(0, Math.ceil((resendAt - now) / 1000));

  // Tick while the resend wait is running.
  useEffect(() => {
    if (resendAt <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [resendAt]);

  if (auth.status === "signed_in") return <Navigate to="/search" replace />;

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const to = sentTo ?? email.trim();
    setBusy(true);
    setError(null);
    try {
      await startSignIn(to);
      if (sentTo) setResent(true);
      setSentTo(to);
      setCode("");
      setEndsAt(Date.now() + CODE_SECONDS * 1000);
      setExpired(false);
      setResendAt(Date.now() + RESEND_SECONDS * 1000);
      setNow(Date.now());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(e?: FormEvent, typed = code) {
    e?.preventDefault();
    if (!sentTo || busy || typed.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      const me = await verifySignIn(sentTo, typed);
      // Let the filled code and "You're in" register for a beat before the dashboard takes over.
      setWelcome(true);
      setTimeout(() => signedIn(me.email), 1100);
    } catch (err) {
      setError((err as Error).message);
      if (err instanceof ApiError && err.code === "wrong_code") setCode("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="signin">
      <Link to="/" aria-label="Nix home"><Logo height={44} /></Link>

      <main className="signin-card">
        {sentTo ? (
          <form className="stack" onSubmit={verify}>
            <div className="signin-head">
              <div ref={owl} className="signin-owl"><Mascot size={88} mood="happy" look={welcome ? undefined : look} /></div>
              {!welcome && <CodeTimer key={endsAt} endsAt={endsAt} total={CODE_SECONDS} onExpire={() => setExpired(true)} />}
            </div>
            <h1>{welcome ? "You're in." : "Check your email."}</h1>
            <p>{welcome ? <>Signed in as <strong>{sentTo}</strong>.</> : <>Nix sent a 6-digit code to <strong>{sentTo}</strong>.</>}</p>
            <div className="field">
              <label htmlFor="code" className="field-label">Code</label>
              <CodeBoxes
                value={code}
                disabled={expired}
                done={welcome}
                onChange={(v) => {
                  setCode(v);
                  if (v.length === 6) verify(undefined, v); // sign in as soon as the last digit is in
                }}
              />
            </div>
            {expired ? (
              <ErrorNote compact title="This code has expired" actions={<button type="button" className="btn btn--small" disabled={busy} onClick={() => send()}>Send a new code</button>} />
            ) : error && <ErrorNote compact>{error}</ErrorNote>}
            {resent && !error && <p className="muted small" aria-live="polite">New code sent. Use the latest one.</p>}
            <button className="btn btn--block" disabled={code.length !== 6 || busy || expired || welcome}>{welcome ? "Opening your Nix…" : busy ? "Checking…" : "Sign in"}</button>
            {!welcome && (
            <p className="muted small">
              Nothing there? Check spam, or{" "}
              {resendIn > 0 ? (
                <span className="resend-wait" aria-live="off">send a new code in {resendIn}s</span>
              ) : (
                <button type="button" className="linkish" disabled={busy} onClick={() => send()}>send a new code</button>
              )}.{" "}
              <button type="button" className="linkish" onClick={() => { setSentTo(null); setError(null); setResent(false); }}>Use a different email</button>
            </p>
            )}
          </form>
        ) : (
          <form className="stack" onSubmit={send}>
            <div ref={owl} className="signin-owl"><Mascot size={88} look={look} /></div>
            <h1>Your own Nix.</h1>
            <p>Sign in with your email. Nix keeps your search and your feed private to you.</p>
            <div className="field">
              <label htmlFor="email" className="field-label">Email</label>
              <input id="email" className="input" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            {error && <ErrorNote compact>{error}</ErrorNote>}
            <button className="btn btn--block" disabled={!email.trim() || busy}>{busy ? "Sending…" : "Email me a code"}</button>
            <p className="muted small">No password to remember. Nix only stores your email.</p>
          </form>
        )}
      </main>
    </div>
  );
}
