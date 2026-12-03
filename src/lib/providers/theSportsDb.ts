import type { Match, MatchStatus, Provider } from "../types";
import { addDays, localDay } from "../dates";

// https://www.thesportsdb.com — ücretsiz, gönüllü verisi. "123" herkese açık test anahtarıdır.
// THESPORTSDB_ENABLED=1 ile açılır. THESPORTSDB_LEAGUES virgülle lig kimlikleri
// (varsayılan 4339 = Süper Lig). Boş bırakılırsa günün tüm futbol maçları alınır.

interface TsdbEvent {
  idEvent: string;
  strTimestamp?: string;
  dateEvent: string;
  strTime?: string;
  strLeague: string;
  strCountry?: string;
  strHomeTeam: string;
  strAwayTeam: string;
  idHomeTeam?: string;
  idAwayTeam?: string;
  strHomeTeamBadge?: string;
  strAwayTeamBadge?: string;
  intHomeScore: string | null;
  intAwayScore: string | null;
  strStatus?: string;
}

const key = () => process.env.THESPORTSDB_KEY || "123";
const BASE = () => `https://www.thesportsdb.com/api/v1/json/${key()}`;

function toIso(e: TsdbEvent): string {
  if (e.strTimestamp) return new Date(e.strTimestamp.replace(/(\+00:00)?$/, "Z")).toISOString();
  return new Date(`${e.dateEvent}T${e.strTime || "12:00:00"}Z`).toISOString();
}

const num = (s: string | null) => (s == null || s === "" ? null : Number(s));

function mapStatus(e: TsdbEvent): MatchStatus {
  const s = (e.strStatus || "").toUpperCase();
  if (["FT", "AET", "PEN", "MATCH FINISHED"].includes(s)) return "FINISHED";
  if (["1H", "2H", "HT", "ET", "LIVE"].includes(s)) return "LIVE";
  if (["PST", "POSTPONED", "CANC", "ABD"].includes(s)) return "POSTPONED";
  if (num(e.intHomeScore) != null && num(e.intAwayScore) != null) return "FINISHED";
  return "SCHEDULED";
}

function toMatch(e: TsdbEvent): Match {
  return {
    id: `tsdb:${e.idEvent}`,
    source: "TheSportsDB",
    competition: e.strLeague,
    country: e.strCountry,
    utcDate: toIso(e),
    status: mapStatus(e),
    home: e.strHomeTeam,
    away: e.strAwayTeam,
    homeId: e.idHomeTeam,
    awayId: e.idAwayTeam,
    homeLogo: e.strHomeTeamBadge,
    awayLogo: e.strAwayTeamBadge,
    homeScore: num(e.intHomeScore),
    awayScore: num(e.intAwayScore),
  };
}

async function events(path: string, revalidate: number, field = "events"): Promise<TsdbEvent[]> {
  const res = await fetch(`${BASE()}/${path}`, { next: { revalidate } });
  if (!res.ok) throw new Error(`TheSportsDB ${res.status}`);
  const data = (await res.json()) as Record<string, TsdbEvent[] | null>;
  return data[field] ?? [];
}

const finishedNewest = (list: TsdbEvent[]) =>
  list
    .map(toMatch)
    .filter((m) => m.status === "FINISHED")
    .sort((a, b) => b.utcDate.localeCompare(a.utcDate))
    .slice(0, 10);

export const theSportsDb: Provider = {
  name: "TheSportsDB",
  enabled: () => process.env.THESPORTSDB_ENABLED === "1",
  async getMatches(date, tz) {
    const leagues = (process.env.THESPORTSDB_LEAGUES ?? "4339")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const days = [addDays(date, -1), date, addDays(date, 1)];
    const paths = days.flatMap((d) =>
      leagues.length ? leagues.map((l) => `eventsday.php?d=${d}&l=${l}`) : [`eventsday.php?d=${d}&s=Soccer`],
    );
    const results = await Promise.all(paths.map((p) => events(p, 120)));
    return results
      .flat()
      .filter((e) => localDay(toIso(e), tz) === date)
      .map(toMatch);
  },
  async getDetail(id) {
    const [e] = await events(`lookupevent.php?id=${id}`, 60);
    if (!e) throw new Error("Maç bulunamadı");
    const match = toMatch(e);
    const notes = ["TheSportsDB ücretsiz anahtarla takım başına yalnızca son 5 maçı veriyor."];
    const slug = (s: string) => s.replace(/ /g, "_");
    const [h2hA, h2hB, homeLast, awayLast] = await Promise.all([
      events(`searchevents.php?e=${encodeURIComponent(`${slug(e.strHomeTeam)}_vs_${slug(e.strAwayTeam)}`)}`, 21600, "event").catch(() => []),
      events(`searchevents.php?e=${encodeURIComponent(`${slug(e.strAwayTeam)}_vs_${slug(e.strHomeTeam)}`)}`, 21600, "event").catch(() => []),
      e.idHomeTeam ? events(`eventslast.php?id=${e.idHomeTeam}`, 21600, "results").catch(() => []) : [],
      e.idAwayTeam ? events(`eventslast.php?id=${e.idAwayTeam}`, 21600, "results").catch(() => []) : [],
    ]);
    return {
      match,
      h2h: finishedNewest([...h2hA, ...h2hB]),
      homeLast: finishedNewest(homeLast),
      awayLast: finishedNewest(awayLast),
      notes,
    };
  },
};
