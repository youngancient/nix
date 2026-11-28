import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { IconArea, IconFeed, IconHeart, IconLink, IconSearch } from "./components/Icons";
import { CityPicker } from "./components/CityPicker";
import { Logo } from "./components/Logo";
import { AuthProvider, useAuth } from "./lib/auth";
import { PackProvider, usePack } from "./lib/pack";
import { statusLine, useStatus } from "./lib/status";
import { AreaGuide } from "./screens/AreaGuide";
import { Landing } from "./screens/Landing";
import { Feed } from "./screens/Feed";
import { PasteLink } from "./screens/PasteLink";
import { SignIn } from "./screens/SignIn";
import { TellNix } from "./screens/TellNix";
import { ErrorNote } from "./components/ErrorNote";
import { ErrorBoundary } from "./components/ErrorBoundary";

const NAV = [
  { to: "/search", end: true, icon: <IconSearch />, word: "Tell Nix" },
  { to: "/feed", end: false, icon: <IconFeed />, word: "Feed" },
  { to: "/saved", end: false, icon: <IconHeart />, word: "Saved" },
  { to: "/check", end: false, icon: <IconLink />, word: "Check a link" },
  { to: "/area", end: false, icon: <IconArea />, word: "Areas" },
];

/** Wide screens: a sticker-sheet side panel with the logo and big tabs. */
function SidePanel() {
  const { pack } = usePack();
  const { pathname } = useLocation();
  const raw = useStatus();
  // Before there's a search, the Tell Nix screen itself says what to do, so the panel stays quiet.
  const status = raw && !raw.hasSearch ? null : statusLine(raw);
  return (
    <aside className="side">
      <Link to="/" className="side-brand" aria-label="Nix home">
        <Logo height={62} tone="dark" tagline />
      </Link>
      <nav className="side-nav" aria-label="Main">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => (isActive || (n.to === "/feed" && pathname.startsWith("/listing")) ? "active" : undefined)}>
            {n.icon}
            {n.word}
          </NavLink>
        ))}
      </nav>
      <div className="side-foot">
        <CityPicker />
        {status && (
          <p className="small" aria-live="polite">
            <span className={`status-dot${status.live ? " status-dot--live" : ""}`} aria-hidden />
            {status.text}
          </p>
        )}
        <Account />
      </div>
    </aside>
  );
}

/** Narrow screens: logo on top, thumb-reach tabs at the bottom. */
function TopBar() {
  const { pack } = usePack();
  return (
    <header className="topbar">
      <Link to="/" className="topbar-brand" aria-label="Nix home">
        <Logo height={36} />
      </Link>
      <div className="topbar-right">
        <CityPicker align="end" />
        <Account compact />
      </div>
    </header>
  );
}

/** Who's signed in, and the way out. */
function Account({ compact = false }: { compact?: boolean }) {
  const { auth, signOut } = useAuth();
  if (auth.status !== "signed_in") return null;
  return (
    <div className={`account${compact ? " account--compact" : ""}`}>
      {!compact && <span className="account-email" title={auth.email}>{auth.email}</span>}
      <button type="button" className="account-out" onClick={signOut}>Sign out</button>
    </div>
  );
}

function TabBar() {
  return (
    <nav className="tabbar" aria-label="Main">
      {NAV.map((n) => (
        <NavLink key={n.to} to={n.to} end={n.end}>{n.icon}{n.word}</NavLink>
      ))}
    </nav>
  );
}

export function App() {
  return (
    <ErrorBoundary whole>
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/signin" element={<SignIn />} />
          <Route path="*" element={<SignedIn />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
    </ErrorBoundary>
  );
}

/** The dashboard is only for signed-in people; everyone else goes to sign in. */
function SignedIn() {
  const { auth, retry } = useAuth();
  if (auth.status === "loading") return <p className="gate muted" aria-busy="true">Loading Nix…</p>;
  if (auth.status === "error")
    return (
      <div className="gate"><ErrorNote title="Nix didn't load" onRetry={retry}>{auth.message}</ErrorNote></div>
    );
  if (auth.status === "signed_out") return <Navigate to="/signin" replace />;
  return <Dashboard />;
}

/** The app itself: side panel or tab bar around the four screens. */
function Dashboard() {
  const { pathname } = useLocation();
  return (
      <PackProvider>
        <div className="shell">
          <SidePanel />
          <div className="content">
            <TopBar />
            <main className="main">
              <ErrorBoundary resetKey={pathname}>
              <Routes>
                <Route path="/search" element={<TellNix />} />
                <Route path="/feed" element={<Feed />} />
                <Route path="/saved" element={<Feed view="saved" />} />
                <Route path="/saved/:id" element={<Feed view="saved" />} />
                <Route path="/listing/:id" element={<Feed />} />
                <Route path="/area" element={<AreaGuide />} />
                <Route path="/area/:slug" element={<AreaGuide />} />
                <Route path="/check" element={<PasteLink />} />
                <Route path="*" element={<Navigate to="/search" replace />} />
              </Routes>
              </ErrorBoundary>
            </main>
          </div>
          <TabBar />
        </div>
      </PackProvider>
  );
}
