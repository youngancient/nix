import { Component, type ErrorInfo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Mascot } from "./Mascot";

/**
 * Catches a crash while drawing part of the app and shows a way out instead of a blank page.
 * `resetKey` (e.g. the current path) clears the crash when it changes, so moving to another screen recovers.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string; whole?: boolean }, { crashed: boolean }> {
  state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Nix screen crashed", error, info.componentStack);
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.crashed && prev.resetKey !== this.props.resetKey) this.setState({ crashed: false });
  }

  render() {
    if (!this.state.crashed) return this.props.children;
    const { whole } = this.props;
    return (
      <div className={`crash${whole ? " crash--whole" : ""}`} role="alert">
        <div className="crash-card">
          <div className="crash-owl">
            <Mascot size={96} />
            <span className="crash-tape" aria-hidden />
          </div>
          <h1>Something broke {whole ? "in Nix" : "on this screen"}.</h1>
          <p>It's a bug on Nix's side, not something you did. Your search and feed are safe. Reloading usually fixes it.</p>
          <div className="crash-actions">
            <button type="button" className="btn" onClick={() => window.location.reload()}>Reload</button>
            {whole ? (
              <a className="btn btn--quiet" href="/search">Go to Tell Nix</a>
            ) : (
              <Link className="btn btn--quiet" to="/search" onClick={() => this.setState({ crashed: false })}>Go to Tell Nix</Link>
            )}
          </div>
        </div>
      </div>
    );
  }
}
