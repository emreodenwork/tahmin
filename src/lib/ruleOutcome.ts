import type { Match } from "./types";

/** Biten maçta kuralın tuttuğunu gösterir; bitmemişse null */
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
    default: return null;
  }
}
