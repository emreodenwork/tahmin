// ESPN'in herkese açık NBA skor servisi (anahtar gerekmez, ücretsiz). Maçlar, canlı skor ve biten maçların
// sonuçları buradan gelir. Resmi olarak belgelenmemiştir; kapatmak için NBA_ENABLED=0.
import { addDays } from "../dates";

const BASE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard";

export type NbaStatus = "SCHEDULED" | "LIVE" | "FINISHED" | "POSTPONED";

export interface NbaGame {
  id: string;
  utcDate: string;
  status: NbaStatus;
  home: string;
  away: string;
  /** Tam takım adları (Nesine eşleştirmesi için) */
  homeFull: string;
  awayFull: string;
  homeId: string;
  awayId: string;
  homeLogo?: string;
  awayLogo?: string;
  homeScore: number | null;
  awayScore: number | null;
  /** Oynanıyorsa periyot ve saat ("Q3 4:12", "Devre arası") */
  clock?: string;
  /** Piyasa çizgileri (sadece modele girdi; sitede gösterilmez). spread: ev sahibi açısından (−4.5 = ev sahibi 4.5 önde) */
  mktTotal?: number;
  mktSpread?: number;
}

interface Ev {
  id: string;
  date: string;
  competitions: {
    status: { displayClock?: string; period?: number; type: { name: string; state: string } };
    competitors: {
      homeAway: "home" | "away";
      score?: string;
      team: { id: string; abbreviation?: string; displayName: string; shortDisplayName?: string; logo?: string };
    }[];
    odds?: { details?: string; overUnder?: number }[];
  }[];
}

export const nbaEnabled = () => process.env.NBA_ENABLED !== "0";
const ymd = (d: string) => d.replace(/-/g, "");

function toGame(e: Ev): NbaGame | null {
  const c = e.competitions?.[0];
  const h = c?.competitors.find((x) => x.homeAway === "home");
  const a = c?.competitors.find((x) => x.homeAway === "away");
  if (!c || !h || !a) return null;
  const n = c.status.type.name;
  const state = c.status.type.state;
  const status: NbaStatus = /POSTPONED|CANCELED|SUSPENDED/.test(n) ? "POSTPONED" : state === "post" ? "FINISHED" : state === "in" ? "LIVE" : "SCHEDULED";
  const sc = (x?: string) => (status === "SCHEDULED" || status === "POSTPONED" || x == null || x === "" ? null : Number(x));
  const o = c.odds?.[0];
  let mktSpread: number | undefined;
  const m = o?.details?.match(/^([A-Z]{2,4})\s+(-\d+(?:\.\d+)?)$/);
  if (m) {
    const v = Math.abs(Number(m[2]));
    if (m[1] === h.team.abbreviation) mktSpread = -v;
    else if (m[1] === a.team.abbreviation) mktSpread = v;
  } else if (o?.details && /^EVEN$/i.test(o.details)) mktSpread = 0;
  const q = c.status.period ?? 1;
  const period = q > 4 ? `UZ${q - 4 > 1 ? q - 4 : ""}` : `Q${q}`;
  const clock = status !== "LIVE" ? undefined : /HALFTIME/.test(n) ? "Devre arası" : /END_PERIOD/.test(n) ? `${period} sonu` : `${period} ${c.status.displayClock ?? ""}`.trim();
  return {
    id: e.id,
    utcDate: new Date(e.date).toISOString(),
    status,
    home: h.team.shortDisplayName ?? h.team.displayName,
    away: a.team.shortDisplayName ?? a.team.displayName,
    homeFull: h.team.displayName,
    awayFull: a.team.displayName,
    homeId: h.team.id,
    awayId: a.team.id,
    homeLogo: h.team.logo,
    awayLogo: a.team.logo,
    homeScore: sc(h.score),
    awayScore: sc(a.score),
    clock,
    mktTotal: o?.overUnder && o.overUnder > 150 ? o.overUnder : undefined,
    mktSpread,
  };
}

async function board(dates: string, revalidate: number): Promise<NbaGame[]> {
  const res = await fetch(`${BASE}?dates=${dates}`, { next: { revalidate }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`ESPN NBA ${res.status}`);
  const j = (await res.json()) as { events?: Ev[] };
  return (j.events ?? []).map(toGame).filter((g): g is NbaGame => !!g);
}

/** NBA "günü": yerel saatle 10:00'dan ertesi gün 10:00'a (maçlar Türkiye'de gece oynanır) */
export const nbaDay = (utc: string, tz: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.parse(utc) - 10 * 3600_000));

export async function getNbaGames(date: string, tz: string, revalidate = 60): Promise<NbaGame[]> {
  const rs = await Promise.all([board(ymd(date), revalidate), board(ymd(addDays(date, 1)), revalidate)]);
  const seen = new Set<string>();
  return rs.flat().filter((g) => !seen.has(g.id) && seen.add(g.id) && nbaDay(g.utcDate, tz) === date).sort((a, b) => a.utcDate.localeCompare(b.utcDate));
}

/** Verilen günden önceki son 45 günün biten maçları (güç puanı için). ESPN NBA tarih aralığını kabul etmediği için gün gün çekilir; sonuçlar 12 saat önbellekte kalır */
export async function getNbaPool(date: string): Promise<NbaGame[]> {
  const days = Array.from({ length: 46 }, (_, i) => addDays(date, -45 + i));
  const out: NbaGame[] = [];
  for (let i = 0; i < days.length; i += 12) {
    const rs = await Promise.allSettled(days.slice(i, i + 12).map((d) => board(ymd(d), 12 * 3600)));
    for (const r of rs) if (r.status === "fulfilled") out.push(...r.value);
  }
  const seen = new Set<string>();
  return out.filter((g) => g.status === "FINISHED" && g.homeScore != null && g.awayScore != null && !seen.has(g.id) && seen.add(g.id));
}
