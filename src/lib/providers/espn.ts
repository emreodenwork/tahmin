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
    competitors: { homeAway: "home" | "away"; score?: string; team: { id: string; displayName: string; logo?: string } }[];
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
  };
}

async function board(lg: string, dates: string, revalidate: number): Promise<Match[]> {
  const res = await fetch(`${BASE}/${lg}/scoreboard?dates=${dates}`, { next: { revalidate } });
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
