import type { Match } from "./types";

export type Res = "G" | "B" | "M"; // Galibiyet, Beraberlik, Mağlubiyet

export interface Team { name: string; id?: string }

export function isHome(m: Match, t: Team): boolean {
  if (t.id && m.homeId) return m.homeId === t.id;
  return m.home === t.name;
}

export function resultFor(m: Match, t: Team): { res: Res; gf: number; ga: number } | null {
  if (m.homeScore == null || m.awayScore == null) return null;
  const home = isHome(m, t);
  const gf = home ? m.homeScore : m.awayScore;
  const ga = home ? m.awayScore : m.homeScore;
  return { res: gf > ga ? "G" : gf < ga ? "M" : "B", gf, ga };
}

export interface Summary {
  played: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  cleanSheets: number;
  btts: number;
  over25: number;
  form: Res[];
}

export function summarize(matches: Match[], t: Team): Summary {
  const s: Summary = { played: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, cleanSheets: 0, btts: 0, over25: 0, form: [] };
  for (const m of matches) {
    const r = resultFor(m, t);
    if (!r) continue;
    s.played++;
    s.gf += r.gf;
    s.ga += r.ga;
    if (r.res === "G") s.w++;
    else if (r.res === "B") s.d++;
    else s.l++;
    if (r.ga === 0) s.cleanSheets++;
    if (r.gf > 0 && r.ga > 0) s.btts++;
    if (r.gf + r.ga > 2.5) s.over25++;
    s.form.push(r.res);
  }
  return s;
}

/** Form puanı: son maçlardan toplanan puan (G=3, B=1) */
export function formPoints(s: Summary) {
  return s.w * 3 + s.d;
}
