"use client";

import { useSyncExternalStore } from "react";
import type { Match } from "./types";

export interface Prediction {
  matchId: string;
  home: number;
  away: number;
  homeTeam: string;
  awayTeam: string;
  competition: string;
  utcDate: string;
  savedAt: string;
  /** Maç bitince doldurulur */
  result?: { home: number; away: number };
}

type Store = Record<string, Prediction>;

const KEY = "tahmin:predictions:v1";
const listeners = new Set<() => void>();
let cache: Store | null = null;
const EMPTY: Store = {};

function read(): Store {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(KEY) || "{}") as Store;
  } catch {
    cache = {};
  }
  return cache;
}

function write(next: Store) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* gizli sekme vb. — bellekte kalır */
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      l();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

export function usePredictions(): Store {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

export function isLocked(m: Match): boolean {
  return m.status !== "SCHEDULED" || Date.now() >= Date.parse(m.utcDate);
}

export function savePrediction(m: Match, home: number, away: number) {
  if (isLocked(m)) return;
  const store = read();
  write({
    ...store,
    [m.id]: {
      matchId: m.id,
      home,
      away,
      homeTeam: m.home,
      awayTeam: m.away,
      competition: m.competition,
      utcDate: m.utcDate,
      savedAt: new Date().toISOString(),
    },
  });
}

export function removePrediction(m: Match) {
  if (isLocked(m)) return;
  const { [m.id]: _removed, ...rest } = read();
  void _removed;
  write(rest);
}

/** Biten maçların skorlarını tahminlere işler */
export function syncResults(matches: Match[]) {
  const store = read();
  let changed = false;
  const next = { ...store };
  for (const m of matches) {
    const p = next[m.id];
    if (!p || m.status !== "FINISHED" || m.homeScore == null || m.awayScore == null) continue;
    if (p.result?.home === m.homeScore && p.result?.away === m.awayScore) continue;
    next[m.id] = { ...p, result: { home: m.homeScore, away: m.awayScore } };
    changed = true;
  }
  if (changed) write(next);
}

export function clearAll() {
  write({});
}
