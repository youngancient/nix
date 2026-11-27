import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { ApiError, getMe, signOut as apiSignOut } from "../api";

type AuthState = { status: "loading" } | { status: "signed_out" } | { status: "signed_in"; email: string } | { status: "error"; message: string };

const Ctx = createContext<{ auth: AuthState; signOut: () => Promise<void>; retry: () => void; signedIn: (email: string) => void } | null>(null);

/** Who's signed in. Any request that comes back "signed out" flips this, so an expired session lands on sign-in. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    getMe()
      .then((me) => setAuth({ status: "signed_in", email: me.email }))
      .catch((e) => setAuth(e instanceof ApiError && e.status === 401 ? { status: "signed_out" } : { status: "error", message: (e as Error).message }));
  }, [attempt]);

  useEffect(() => {
    const out = () => setAuth({ status: "signed_out" });
    window.addEventListener("nix:signed-out", out);
    return () => window.removeEventListener("nix:signed-out", out);
  }, []);

  const signOut = useCallback(async () => {
    await apiSignOut().catch(() => {});
    setAuth({ status: "signed_out" });
  }, []);
  const signedIn = useCallback((email: string) => setAuth({ status: "signed_in", email }), []);
  const retry = useCallback(() => setAttempt((a) => a + 1), []);

  return <Ctx.Provider value={{ auth, signOut, retry, signedIn }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}
