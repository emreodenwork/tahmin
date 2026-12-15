import type { Match, MatchStatus, Provider } from "../types";
import { addDays, localDay } from "../dates";

// ESPN'in herkese açık skor servisi (anahtar gerekmez). Kupa maçları, canlı skor ve DraftKings'in
// ana alt/üst çizgisi için kullanılır. Resmi olarak belgelenmemiştir; kapatmak için ESPN_ENABLED=0.

const BASE = "https://site.api.espn.com/apis/site/v2/sports/soccer";

/** ESPN lig kodu → ülke (takım adı eşleştirmesinde aynı ülke kontrolü için) */
const LEAGUES: Record<string, string> = {
  "ita.coppa_italia": "Italy",
  "esp.copa_del_rey": "Spain",
  "eng.fa": "England",
  "eng.league_cup": "England",
  "ger.dfb_pokal": "Germany",
  "fra.coupe_de_france": "France",
  "uefa.champions": "Europe",
  "uefa.europa": "Europe",
  "uefa.europa.conf": "Europe",
  "eng.1": "England",
  "esp.1": "Spain",
  "ita.1": "Italy",
  "ger.1": "Germany",
  "fra.1": "France",
  "tur.1": "Turkey",
  "ned.1": "Netherlands",
  "ger.2": "Germany",
  "ned.2": "Netherlands",
  // Ek ligler (11 Ara): ESPN'in bildiği ve maç istatistiği/skoru olan diğer ligler. Geçersiz kod sadece hata verir, atlanır.
  "eng.2": "England", "eng.3": "England", "eng.4": "England", "esp.2": "Spain", "ita.2": "Italy",
  "fra.2": "France", "ger.3": "Germany", "bel.1": "Belgium", "sco.1": "Scotland", "sco.2": "Scotland",
  "tur.2": "Turkey", "gre.1": "Greece", "aut.1": "Austria", "sui.1": "Switzerland", "den.1": "Denmark",
  "swe.1": "Sweden", "nor.1": "Norway", "pol.1": "Poland", "cze.1": "Czechia", "rou.1": "Romania",
  "cro.1": "Croatia", "srb.1": "Serbia", "ukr.1": "Ukraine", "rus.1": "Russia", "por.2": "Portugal",
  "bra.1": "Brazil", "arg.1": "Argentina", "usa.1": "USA", "mex.1": "Mexico", "col.1": "Colombia",
  "chi.1": "Chile", "jpn.1": "Japan", "kor.1": "South Korea", "chn.1": "China", "aus.1": "Australia",
  "sau.1": "Saudi Arabia",
  "por.1": "Portugal",
};

export interface EspnOdds {
  bookmaker: string;
  line: number;
  over?: number;
  under?: number;
}

interface EspnEvent {
  id: string;
  date: string;
  competitions: {
    status: { type: { name: string; state: string } };
    competitors: {
      homeAway: "home" | "away";
      score?: string;
      team: { id: string; displayName: string; logo?: string };
      linescores?: { value?: number; displayValue?: string }[];
    }[];
    odds?: { overUnder?: number; provider?: { name?: string }; total?: { over?: { close?: { odds?: string } }; under?: { close?: { odds?: string } } } }[];
  }[];
}

interface EspnBoard {
  leagues?: { name?: string }[];
  events?: EspnEvent[];
}

/** Amerikan oranı → ondalık (−125 → 1.80, +150 → 2.50) */
function decimal(us?: string): number | undefined {
  const n = Number(us);
  if (!us || !isFinite(n) || n === 0) return undefined;
  return Math.round((n > 0 ? 1 + n / 100 : 1 + 100 / -n) * 100) / 100;
}

function status(s: string, state: string): MatchStatus {
  if (/POSTPONED|CANCELED|SUSPENDED/.test(s)) return "POSTPONED";
  if (state === "post") return "FINISHED";
  if (state === "in") return "LIVE";
  return "SCHEDULED";
}

const ymd = (d: string) => d.replace(/-/g, "");

/** Maç kimliğine göre son görülen oranlar (öneri kartlarına eklemek için) */
const oddsById = new Map<string, EspnOdds>();
export const espnOdds = (id: string) => oddsById.get(id);

function toMatch(lg: string, comp: string, e: EspnEvent): Match | null {
  const c = e.competitions[0];
  const h = c?.competitors.find((x) => x.homeAway === "home");
  const a = c?.competitors.find((x) => x.homeAway === "away");
  if (!c || !h || !a) return null;
  const st = status(c.status.type.name, c.status.type.state);
  const id = `espn:${lg}:${e.id}`;
  const o = c.odds?.[0];
  if (o?.overUnder) {
    oddsById.set(id, {
      bookmaker: o.provider?.name ?? "ESPN",
      line: o.overUnder,
      over: decimal(o.total?.over?.close?.odds),
      under: decimal(o.total?.under?.close?.odds),
    });
  }
  const sc = (x?: string) => (st === "SCHEDULED" || st === "POSTPONED" || x == null || x === "" ? null : Number(x));
  // İlk yarı skoru: periyot skorlarının ilki (biten maçlarda İY önerileri bununla işlenir)
  const ht = (x: typeof h) => {
    if (st !== "FINISHED" || !x.linescores?.length) return null;
    const v = x.linescores[0].value ?? Number(x.linescores[0].displayValue);
    return v != null && isFinite(v) ? v : null;
  };
  const htHome = ht(h), htAway = ht(a);
  return {
    id,
    source: "ESPN",
    competition: comp,
    country: LEAGUES[lg],
    utcDate: new Date(e.date).toISOString(),
    status: st,
    home: h.team.displayName,
    away: a.team.displayName,
    homeId: h.team.id,
    awayId: a.team.id,
    leagueId: lg,
    homeLogo: h.team.logo,
    awayLogo: a.team.logo,
    homeScore: sc(h.score),
    awayScore: sc(a.score),
    ...(htHome != null && htAway != null ? { htHome, htAway } : {}),
  };
}

async function board(lg: string, dates: string, revalidate: number): Promise<Match[]> {
  const res = await fetch(`${BASE}/${lg}/scoreboard?dates=${dates}`, { next: { revalidate }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`ESPN ${lg} ${res.status}`);
  const j = (await res.json()) as EspnBoard;
  const comp = j.leagues?.[0]?.name ?? lg;
  return (j.events ?? []).map((e) => toMatch(lg, comp, e)).filter((m): m is Match => !!m);
}

export const espn: Provider = {
  name: "ESPN",
  enabled: () => process.env.ESPN_ENABLED !== "0",
  async getMatches(date, tz) {
    // ESPN günleri ABD saatine göre; yerel gün iki ESPN gününe yayılabilir
    const days = [date, addDays(date, 1)];
    const results = await Promise.allSettled(
      Object.keys(LEAGUES).flatMap((lg) => days.map((d) => board(lg, ymd(d), 60))),
    );
    const out: Match[] = [];
    for (const r of results) if (r.status === "fulfilled") out.push(...r.value);
    const fail = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (!out.length && fail) throw new Error(`bağlanılamadı (${fail.reason instanceof Error ? fail.reason.message : fail.reason})`);
    return out.filter((m) => localDay(m.utcDate, tz) === date);
  },
  async getRecentPool(date, today, opts) {
    // ESPN'den gelen ve başka kaynağın (football-data / TheSportsDB) form vermediği liglerin son maçları.
    // Lig başına tek istek (tarih aralığı), 6 saat önbellek.
    const covered = new Set(["eng.1", "esp.1", "ita.1", "ger.1", "fra.1", "tur.1", "ned.1", "por.1", "uefa.champions", "uefa.europa", "uefa.europa.conf"]);
    const ids = [...new Set(today.filter((m) => m.source === "ESPN" && m.leagueId && !covered.has(m.leagueId)).map((m) => m.leagueId!))];
    if (!ids.length) return { pool: [], notes: [] };
    const days = Math.min(120, opts?.historyDays ?? 90);
    const from = ymd(addDays(date, -days)), to = ymd(addDays(date, -1));
    const rs = await Promise.allSettled(ids.map((lg) => board(lg, `${from}-${to}&limit=400`, 6 * 3600)));
    const pool: Match[] = [];
    for (const r of rs) if (r.status === "fulfilled") pool.push(...r.value.filter((m) => m.status === "FINISHED"));
    return { pool, notes: [] };
  },
  async getDetail(nativeId) {
    // nativeId = "<lig>:<etkinlik>"
    const i = nativeId.lastIndexOf(":");
    const lg = nativeId.slice(0, i);
    const ev = nativeId.slice(i + 1);
    const res = await fetch(`${BASE}/${lg}/summary?event=${ev}`, { next: { revalidate: 30 } });
    if (!res.ok) throw new Error(`ESPN ${res.status}`);
    const j = (await res.json()) as { header?: { league?: { name?: string }; competitions?: EspnEvent["competitions"] & { date?: string }[] } };
    const c = j.header?.competitions?.[0] as (EspnEvent["competitions"][number] & { date: string }) | undefined;
    if (!c) throw new Error("Maç bulunamadı");
    const m = toMatch(lg, j.header?.league?.name ?? lg, { id: ev, date: c.date, competitions: [c] });
    if (!m) throw new Error("Maç bulunamadı");
    return { match: m, h2h: [], homeLast: [], awayLast: [], notes: ["Bu maç ESPN'den geliyor; geçmiş maç listesi yok."] };
  },
};

// ---- Canlı maçlar (dakika, kırmızı kart, şut istatistikleri) ----

/** Ligin maç başı gol ortalaması (canlı modelin temel hızı) */
export const LEAGUE_GOALS: Record<string, number> = {
  "tur.1": 2.8, "eng.1": 2.85, "esp.1": 2.6, "ita.1": 2.65, "ger.1": 3.1, "fra.1": 2.75,
  "ned.1": 3.1, "ger.2": 3.0, "ned.2": 3.3, "eng.2": 2.6, "eng.3": 2.6, "eng.4": 2.5, "esp.2": 2.3, "ita.2": 2.5, "fra.2": 2.4, "bel.1": 2.9, "sco.1": 2.7, "gre.1": 2.3, "aut.1": 3.1, "sui.1": 3.1, "den.1": 3.0, "swe.1": 3.0, "nor.1": 3.1, "bra.1": 2.5, "arg.1": 2.2, "usa.1": 3.0, "mex.1": 2.8, "jpn.1": 2.6, "kor.1": 2.6, "aus.1": 3.1, "sau.1": 3.0, "por.1": 2.6, "uefa.champions": 3.0, "uefa.europa": 2.8, "uefa.europa.conf": 2.8,
};

interface EspnLiveEvent {
  id: string;
  date: string;
  competitions: {
    status: { clock?: number; displayClock?: string; period?: number; type: { name: string; state: string } };
    competitors: {
      homeAway: "home" | "away";
      score?: string;
      team: { id: string; displayName: string; logo?: string };
      statistics?: { name: string; displayValue?: string }[];
      linescores?: { value?: number; displayValue?: string }[];
    }[];
    details?: { redCard?: boolean; scoringPlay?: boolean; clock?: { displayValue?: string }; type?: { text?: string }; team?: { id?: string } }[];
  }[];
}

export interface LiveMatch {
  id: string;
  league: string;
  leagueId: string;
  home: string;
  away: string;
  homeLogo?: string;
  awayLogo?: string;
  homeGoals: number;
  awayGoals: number;
  minute: number;
  period: number;
  halftime: boolean;
  clock: string;
  homeReds: number;
  awayReds: number;
  /** İlk yarı skoru (ikinci yarıda) */
  htHome?: number;
  htAway?: number;
  homeStats: { shots?: number; onTarget?: number; corners?: number; possession?: number };
  awayStats: { shots?: number; onTarget?: number; corners?: number; possession?: number };
}

/** "45'+2'" → 47, "67'" → 67; yoksa saat saniyesinden */
function parseMinute(display: string | undefined, clock: number | undefined): number {
  const m = display?.match(/(\d+)'?(?:\s*\+\s*(\d+))?/);
  if (m) return Number(m[1]) + (m[2] ? Number(m[2]) : 0);
  return clock ? Math.floor(clock / 60) : 0;
}

function stat(list: { name: string; displayValue?: string }[] | undefined, ...names: string[]): number | undefined {
  for (const n of names) {
    const v = list?.find((s) => s.name === n)?.displayValue;
    if (v != null && v !== "" && isFinite(Number(v))) return Number(v);
  }
  return undefined;
}

function toLive(lg: string, comp: string, e: EspnLiveEvent): LiveMatch | null {
  const c = e.competitions[0];
  if (!c || c.status.type.state !== "in") return null;
  const h = c.competitors.find((x) => x.homeAway === "home");
  const a = c.competitors.find((x) => x.homeAway === "away");
  if (!h || !a) return null;
  const reds = (teamId: string) =>
    (c.details ?? []).filter((d) => (d.redCard || /red card/i.test(d.type?.text ?? "")) && d.team?.id === teamId).length;
  const st = (x: typeof h) => ({
    shots: stat(x.statistics, "totalShots", "shots"),
    onTarget: stat(x.statistics, "shotsOnTarget"),
    corners: stat(x.statistics, "wonCorners", "cornerKicks"),
    possession: stat(x.statistics, "possessionPct"),
  });
  const halftime = /HALFTIME/.test(c.status.type.name);
  // İlk yarı skoru: önce periyot skorları, yoksa 45. dakikaya kadarki goller
  const firstHalf = (x: typeof h) => {
    const v = x.linescores?.[0]?.value ?? Number(x.linescores?.[0]?.displayValue);
    if (v != null && isFinite(v)) return v;
    if (!c.details) return undefined;
    return c.details.filter((d) => d.scoringPlay && d.team?.id === x.team.id && parseInt(d.clock?.displayValue ?? "99", 10) <= 45).length;
  };
  const second = !halftime && (c.status.period ?? 1) >= 2;
  return {
    htHome: second ? firstHalf(h) : undefined,
    htAway: second ? firstHalf(a) : undefined,
    id: `espn:${lg}:${e.id}`,
    league: comp,
    leagueId: lg,
    home: h.team.displayName,
    away: a.team.displayName,
    homeLogo: h.team.logo,
    awayLogo: a.team.logo,
    homeGoals: Number(h.score ?? 0) || 0,
    awayGoals: Number(a.score ?? 0) || 0,
    minute: halftime ? 45 : parseMinute(c.status.displayClock, c.status.clock),
    period: halftime ? 1 : c.status.period ?? 1,
    halftime,
    clock: halftime ? "İY" : c.status.displayClock ?? "",
    homeReds: reds(h.team.id),
    awayReds: reds(a.team.id),
    homeStats: st(h),
    awayStats: st(a),
  };
}

/** Şu an oynanan bütün maçlar (her lig için tek istek, 30 sn önbellek) */
export async function getLiveMatches(): Promise<{ matches: LiveMatch[]; errors: string[] }> {
  const results = await Promise.allSettled(
    Object.keys(LEAGUES).map(async (lg) => {
      const res = await fetch(`${BASE}/${lg}/scoreboard`, { next: { revalidate: 30 } });
      if (!res.ok) throw new Error(`ESPN ${lg} ${res.status}`);
      const j = (await res.json()) as { leagues?: { name?: string }[]; events?: EspnLiveEvent[] };
      const comp = j.leagues?.[0]?.name ?? lg;
      return (j.events ?? []).map((e) => toLive(lg, comp, e)).filter((m): m is LiveMatch => !!m);
    }),
  );
  const matches: LiveMatch[] = [];
  const errors: string[] = [];
  for (const r of results) {
    if (r.status === "fulfilled") matches.push(...r.value);
    else errors.push(r.reason instanceof Error ? r.reason.message : String(r.reason));
  }
  return { matches, errors };
}
