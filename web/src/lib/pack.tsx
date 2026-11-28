import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getPacks, getSearch } from "../api";
import type { Pack, Search } from "../types";

interface PackState {
  packs: Pack[];
  pack: Pack | null;
  search: Search | null;
  setSearch: (w: Search) => void;
  setCity: (id: string) => void;
  error: string | null;
  retry: () => void;
}

const Ctx = createContext<PackState | null>(null);

/** Loads the city packs and saved search once. The active pack drives every local word, price and area in the UI. */
export function PackProvider({ children }: { children: ReactNode }) {
  const [packs, setPacks] = useState<Pack[]>([]);
  const [search, setSearch] = useState<Search | null>(null);
  const [city, setCity] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setError(null);
    Promise.all([getPacks(), getSearch()])
      .then(([p, w]) => {
        setPacks(p);
        setSearch(w);
        setCity((c) => c ?? w?.city ?? p[0]?.id ?? null);
      })
      .catch((e: Error) => setError(e.message));
  }, [attempt]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  const value = useMemo(
    () => ({ packs, pack: packs.find((p) => p.id === city) ?? null, search, setSearch, setCity, error, retry }),
    [packs, city, search, error, retry],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePack(): PackState {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePack outside PackProvider");
  return v;
}

/** Prices are stored per year; show them the way the city quotes rent. */
export function formatRent(pack: Pack | null, perYear: number | null): string {
  if (perYear == null) return "Price not stated";
  if (!pack) return String(perYear);
  const amount = pack.rentPeriod === "month" ? perYear / 12 : perYear;
  return `${compactMoney(pack, amount)}/${pack.rentPeriod === "month" ? "mo" : "yr"}`;
}

export function compactMoney(pack: Pack, amount: number): string {
  return new Intl.NumberFormat(pack.locale, {
    style: "currency",
    currency: pack.currency,
    notation: amount >= 100_000 ? "compact" : "standard",
    maximumFractionDigits: amount >= 100_000 ? 1 : 0,
  }).format(amount);
}

export function areaName(pack: Pack | null, slug: string): string {
  const known = pack?.areas.find((a) => a.slug === slug)?.name;
  if (known) return known;
  if (!slug) return "Area not stated";
  return slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function bedLabel(pack: Pack | null, beds: number | null): string {
  if (beds == null) return "Beds not stated";
  return pack?.bedOptions.find((b) => b.beds === beds)?.label ?? `${beds}-bed`;
}

/** "npc" → "Nigeria Property Centre". Pasted listings carry a hostname instead, which reads fine as is. */
export function sourceName(pack: Pack | null, source: string): string {
  if (source === "pasted") return "a listing you pasted";
  return pack?.sourceLabels?.[source] ?? source;
}
