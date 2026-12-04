import type { Match } from "./types";

/** Biten maçta önerinin tuttuğunu gösterir; bitmemişse ya da veri yoksa null */
export function ruleOutcome(id: string, m: Match): boolean | null {
  if (m.status !== "FINISHED" || m.homeScore == null || m.awayScore == null) return null;
  const h = m.homeScore, a = m.awayScore, t = h + a;
  switch (id) {
    case "over25": return t > 2.5;
    case "over15": return t > 1.5;
    case "under25": return t < 2.5;
    case "btts": return h > 0 && a > 0;
    case "home": return h > a;
    case "away": return a > h;
    case "homeOver15": return h > 1.5;
    case "awayOver15": return a > 1.5;
    case "homeWin": return h > a;
    case "awayWin": return a > h;
    case "homeHt05": return m.htHome == null ? null : m.htHome > 0;
    case "awayHt05": return m.htAway == null ? null : m.htAway > 0;
    case "ht05": return m.htHome == null || m.htAway == null ? null : m.htHome + m.htAway > 0;
    default: return null;
  }
}

/**
 * Maç bitmeden kesinleşen sonuçlar da dahil: "üst" pazarları gol sayısına ulaşınca tutmuş sayılır.
 * Kesinleşmemişse null.
 */
export function settledOutcome(id: string, m: Match): boolean | null {
  const done = ruleOutcome(id, m);
  if (done != null || m.status !== "LIVE" || m.homeScore == null || m.awayScore == null) return done;
  const h = m.homeScore, a = m.awayScore, t = h + a;
  switch (id) {
    case "over25": return t >= 3 ? true : null;
    case "over15": return t >= 2 ? true : null;
    case "btts": return h > 0 && a > 0 ? true : null;
    case "homeOver15": return h >= 2 ? true : null;
    case "awayOver15": return a >= 2 ? true : null;
    default: return null;
  }
}
