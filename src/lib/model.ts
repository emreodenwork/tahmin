import type { Match } from "./types";
import type { RuleHit, TeamForm } from "./rules";

// Ağırlıklı istatistik modeli.
// - Ev sahibi için iç saha, deplasman takımı için dış saha maçlarına bakılır (yeterli maç yoksa tüm maçlar).
// - Her pazar için oran = %70 × son 3 maç + %30 × son 10 maç (EMRE'nin istediği ağırlıklar).
// - Lig ortalaması bağlam olarak %15 ağırlıkla eklenir (gollü / az gollü ligler).

export const RECENT_N = 3;
export const LONG_N = 10;
export const W_RECENT = 0.7;
export const W_LONG = 0.3;
export const W_LEAGUE = 0.15;
const MIN_MATCHES = 5;
const MIN_VENUE = 5;
const MIN_LEAGUE = 20;

export type Market = "over25" | "over15" | "btts" | "ht05" | "homeOver15" | "awayOver15" | "homeWin" | "awayWin" | "homeHt05" | "awayHt05";

export const MARKET_LABEL: Record<Market, { short: string; label: string }> = {
  over25: { short: "2.5 Üst", label: "Maç 2.5 üst" },
  over15: { short: "1.5 Üst", label: "Maç 1.5 üst" },
  btts: { short: "KG Var", label: "Karşılıklı gol" },
  ht05: { short: "İY 0.5 Üst", label: "İlk yarıda gol" },
  homeOver15: { short: "Ev 1.5 Üst", label: "Ev sahibi 1.5 üst gol" },
  awayOver15: { short: "Dep 1.5 Üst", label: "Deplasman 1.5 üst gol" },
  homeWin: { short: "MS 1", label: "Ev sahibi kazanır" },
  awayWin: { short: "MS 2", label: "Deplasman kazanır" },
  homeHt05: { short: "Ev İY 0.5 Üst", label: "Ev sahibi ilk yarıda gol atar" },
  awayHt05: { short: "Dep İY 0.5 Üst", label: "Deplasman ilk yarıda gol atar" },
};

export interface Side {
  name: string;
  id?: string;
  venue: "home" | "away";
  /** true: sadece iç saha / dış saha maçları kullanıldı */
  venueOnly: boolean;
  /** Kullanılan maçlar, yeniden eskiye (en fazla 10) */
  list: Match[];
}

function involves(m: Match, name: string, id: string | undefined, side: "home" | "away") {
  const mid = side === "home" ? m.homeId : m.awayId;
  if (id && mid) return mid === id;
  return (side === "home" ? m.home : m.away) === name;
}

export function isHomeIn(m: Match, name: string, id?: string) {
  return involves(m, name, id, "home");
}

/** Takımın maçtan önceki bitmiş maçları (yeniden eskiye), tekrarlar ayıklanmış */
export function history(name: string, id: string | undefined, pool: Match[], before: string): Match[] {
  const seen = new Set<string>();
  return pool
    .filter(
      (m) =>
        m.status === "FINISHED" &&
        m.homeScore != null &&
        m.awayScore != null &&
        m.utcDate < before &&
        (involves(m, name, id, "home") || involves(m, name, id, "away")),
    )
    .sort((a, b) => b.utcDate.localeCompare(a.utcDate))
    .filter((m) => {
      const k = `${m.utcDate.slice(0, 10)}|${m.homeScore}-${m.awayScore}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

export function side(name: string, id: string | undefined, venue: "home" | "away", pool: Match[], before: string): Side | null {
  const all = history(name, id, pool, before);
  if (all.length < MIN_MATCHES) return null;
  const atVenue = all.filter((m) => involves(m, name, id, venue));
  if (atVenue.length >= MIN_VENUE) return { name, id, venue, venueOnly: true, list: atVenue.slice(0, LONG_N) };
  return { name, id, venue, venueOnly: false, list: all.slice(0, LONG_N) };
}

/** Bir maçta, s takımının bakış açısından pazar gerçekleşti mi (veri yoksa null) */
export function eventFor(market: Market, m: Match, s?: Side): boolean | null {
  if (m.homeScore == null || m.awayScore == null) return null;
  const t = m.homeScore + m.awayScore;
  switch (market) {
    case "over25":
      return t > 2.5;
    case "over15":
      return t > 1.5;
    case "btts":
      return m.homeScore > 0 && m.awayScore > 0;
    case "ht05":
      return m.htHome == null || m.htAway == null ? null : m.htHome + m.htAway > 0;
    case "homeWin":
      return m.homeScore > m.awayScore;
    case "awayWin":
      return m.awayScore > m.homeScore;
    case "homeHt05":
      return m.htHome == null ? null : m.htHome > 0;
    case "awayHt05":
      return m.htAway == null ? null : m.htAway > 0;
    case "homeOver15":
    case "awayOver15": {
      if (!s) return null;
      // Ev sahibinin attığı gol ya da deplasmanın attığı gol (takım bazlı pazarlarda s ilgili takım)
      const home = isHomeIn(m, s.name, s.id);
      return (home ? m.homeScore : m.awayScore) > 1.5;
    }
  }
}

export interface Rate {
  /** 0–1 ağırlıklı oran */
  value: number;
  recentHit: number;
  recentN: number;
  longHit: number;
  longN: number;
}

export function weighted(list: Match[], test: (m: Match) => boolean | null): Rate | null {
  const vals = list.map(test).filter((v): v is boolean => v != null);
  if (vals.length < MIN_MATCHES) return null;
  const recent = vals.slice(0, RECENT_N);
  const long = vals.slice(0, LONG_N);
  const rh = recent.filter(Boolean).length;
  const lh = long.filter(Boolean).length;
  return {
    value: W_RECENT * (rh / recent.length) + W_LONG * (lh / long.length),
    recentHit: rh,
    recentN: recent.length,
    longHit: lh,
    longN: long.length,
  };
}

export interface LeagueCtx {
  matches: number;
  avgGoals: number;
  rate: Partial<Record<Market, number>>;
}

export function leagueContext(match: Match, pool: Match[]): LeagueCtx | null {
  const ms = pool.filter(
    (m) => m.source === match.source && m.competition === match.competition && m.status === "FINISHED" && m.homeScore != null && m.utcDate < match.utcDate,
  );
  if (ms.length < MIN_LEAGUE) return null;
  const rate: Partial<Record<Market, number>> = {};
  for (const k of ["over25", "over15", "btts", "ht05", "homeWin", "awayWin", "homeHt05", "awayHt05"] as Market[]) {
    const vals = ms.map((m) => eventFor(k, m)).filter((v): v is boolean => v != null);
    if (vals.length >= MIN_LEAGUE) rate[k] = vals.filter(Boolean).length / vals.length;
  }
  const goals = ms.reduce((s, m) => s + m.homeScore! + m.awayScore!, 0) / ms.length;
  return { matches: ms.length, avgGoals: Math.round(goals * 10) / 10, rate };
}

export interface MarketPrediction {
  /** Kalibrasyondan önceki ham güven */
  raw?: number;
  market: Market;
  /** 0–100 */
  confidence: number;
  reasons: string[];
}

const venueWord = (s: Side) => (s.venueOnly ? (s.venue === "home" ? " (iç saha)" : " (deplasman)") : "");
const reason = (s: Side, r: Rate, what: string) =>
  `${s.name}${venueWord(s)}: son ${r.recentN} maçta ${r.recentHit}/${r.recentN}, son ${r.longN} maçta ${r.longHit}/${r.longN} ${what}`;

export function predictMarkets(h: Side, a: Side, league: LeagueCtx | null): MarketPrediction[] {
  const out: MarketPrediction[] = [];
  const blend = (p: number, k: Market) => {
    const l = league?.rate[k];
    return l == null ? p : (1 - W_LEAGUE) * p + W_LEAGUE * l;
  };
  const leagueReason = (k: Market) =>
    league?.rate[k] != null ? [`Lig ortalaması: maçların %${Math.round(league.rate[k]! * 100)}'i (${league.avgGoals} gol/maç)`] : [];

  for (const [k, what] of [
    ["over25", "2.5 üst"],
    ["over15", "1.5 üst"],
    ["btts", "karşılıklı gol"],
    ["ht05", "ilk yarıda gol"],
  ] as [Market, string][]) {
    const rh = weighted(h.list, (m) => eventFor(k, m));
    const ra = weighted(a.list, (m) => eventFor(k, m));
    if (!rh || !ra) continue;
    const p = blend((rh.value + ra.value) / 2, k);
    out.push({ market: k, confidence: Math.round(p * 100), reasons: [reason(h, rh, what), reason(a, ra, what), ...leagueReason(k)] });
  }

  // Takım bazlı 1.5 üst: takımın attığı gol + rakibin yediği gol
  const teamMarket = (k: "homeOver15" | "awayOver15", att: Side, def: Side) => {
    const ra = weighted(att.list, (m) => (isHomeIn(m, att.name, att.id) ? m.homeScore! : m.awayScore!) > 1.5);
    const rd = weighted(def.list, (m) => (isHomeIn(m, def.name, def.id) ? m.awayScore! : m.homeScore!) > 1.5);
    if (!ra || !rd) return;
    out.push({
      market: k,
      confidence: Math.round(((ra.value + rd.value) / 2) * 100),
      reasons: [reason(att, ra, "2+ gol attı"), reason(def, rd, "2+ gol yedi")],
    });
  };
  teamMarket("homeOver15", h, a);
  teamMarket("awayOver15", a, h);

  // Maç sonucu: takımın kazanma oranı + rakibin kaybetme oranı (ev sahibi iç saha, deplasman dış saha)
  const gf = (s: Side, m: Match) => (isHomeIn(m, s.name, s.id) ? m.homeScore! : m.awayScore!);
  const ga = (s: Side, m: Match) => (isHomeIn(m, s.name, s.id) ? m.awayScore! : m.homeScore!);
  const result = (k: "homeWin" | "awayWin", win: Side, lose: Side) => {
    const rw = weighted(win.list, (m) => gf(win, m) > ga(win, m));
    const rl = weighted(lose.list, (m) => gf(lose, m) < ga(lose, m));
    if (!rw || !rl) return;
    out.push({
      market: k,
      confidence: Math.round(blend((rw.value + rl.value) / 2, k) * 100),
      reasons: [reason(win, rw, "kazandı"), reason(lose, rl, "kaybetti"), ...leagueReason(k)],
    });
  };
  result("homeWin", h, a);
  result("awayWin", a, h);

  // Takım ilk yarı golü: takımın ilk yarıda gol atma oranı + rakibin ilk yarıda gol yeme oranı
  const htGoal = (k: "homeHt05" | "awayHt05", att: Side, def: Side) => {
    const ht = (s: Side, m: Match, own: boolean) => {
      const home = isHomeIn(m, s.name, s.id);
      const v = own === home ? m.htHome : m.htAway;
      return v == null ? null : v > 0;
    };
    const ra = weighted(att.list, (m) => ht(att, m, true));
    const rd = weighted(def.list, (m) => ht(def, m, false));
    if (!ra || !rd) return;
    out.push({
      market: k,
      confidence: Math.round(blend((ra.value + rd.value) / 2, k) * 100),
      reasons: [reason(att, ra, "ilk yarıda gol attı"), reason(def, rd, "ilk yarıda gol yedi")],
    });
  };
  htGoal("homeHt05", h, a);
  htGoal("awayHt05", a, h);
  return out;
}

export function toForm(s: Side): TeamForm {
  const f: TeamForm = { name: s.name, played: 0, wins: 0, draws: 0, losses: 0, over15: 0, over25: 0, under25: 0, btts: 0, scored: 0, conceded: 0, matches: s.list };
  for (const m of s.list) {
    const home = isHomeIn(m, s.name, s.id);
    const gf = home ? m.homeScore! : m.awayScore!;
    const ga = home ? m.awayScore! : m.homeScore!;
    f.played++;
    f.scored += gf;
    f.conceded += ga;
    if (gf > ga) f.wins++;
    else if (gf === ga) f.draws++;
    else f.losses++;
    if (gf + ga > 1.5) f.over15++;
    if (gf + ga > 2.5) f.over25++;
    else f.under25++;
    if (gf > 0 && ga > 0) f.btts++;
  }
  return f;
}

export function toHit(p: MarketPrediction): RuleHit {
  return { id: p.market, short: MARKET_LABEL[p.market].short, label: MARKET_LABEL[p.market].label, confidence: p.confidence, raw: p.raw, reasons: p.reasons };
}
