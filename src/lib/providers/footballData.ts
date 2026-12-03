import type { Match, MatchStatus, Provider } from "../types";
import { addDays, localDay } from "../dates";
import { limitedFetch } from "./fdLimiter";

// https://www.football-data.org — ücretsiz pakette 12 büyük müsabaka, 10 istek/dk.
const BASE = "https://api.football-data.org/v4";

interface FdTeam { id: number; shortName?: string; name: string; crest?: string }
interface FdMatch {
  id: number;
  utcDate: string;
  status: string;
  competition: { name: string };
  area?: { name: string };
  homeTeam: FdTeam;
  awayTeam: FdTeam;
  score: { fullTime: { home: number | null; away: number | null } };
}

function mapStatus(s: string): MatchStatus {
  if (s === "FINISHED" || s === "AWARDED") return "FINISHED";
  if (s === "IN_PLAY" || s === "PAUSED" || s === "LIVE") return "LIVE";
  if (s === "POSTPONED" || s === "SUSPENDED" || s === "CANCELLED") return "POSTPONED";
  return "SCHEDULED";
}

function toMatch(m: FdMatch): Match {
  return {
    id: `fd:${m.id}`,
    source: "football-data.org",
    competition: m.competition.name,
    country: m.area?.name,
    utcDate: m.utcDate,
    status: mapStatus(m.status),
    home: m.homeTeam.shortName || m.homeTeam.name,
    away: m.awayTeam.shortName || m.awayTeam.name,
    homeId: String(m.homeTeam.id),
    awayId: String(m.awayTeam.id),
    homeLogo: m.homeTeam.crest,
    awayLogo: m.awayTeam.crest,
    homeScore: m.score.fullTime.home,
    awayScore: m.score.fullTime.away,
  };
}

async function get<T>(path: string, revalidate: number): Promise<T> {
  const res = await limitedFetch(() =>
    fetch(`${BASE}${path}`, {
      headers: { "X-Auth-Token": process.env.FOOTBALL_DATA_KEY! },
      next: { revalidate },
    }),
  );
  if (!res.ok) throw new Error(`football-data.org ${res.status}`);
  return res.json();
}

const newestFirst = (a: Match, b: Match) => b.utcDate.localeCompare(a.utcDate);

export const footballData: Provider = {
  name: "football-data.org",
  enabled: () => !!process.env.FOOTBALL_DATA_KEY,
  async getMatches(date, tz) {
    const params = new URLSearchParams({ dateFrom: addDays(date, -1), dateTo: addDays(date, 1) });
    const data = await get<{ matches: FdMatch[] }>(`/matches?${params}`, 60);
    return data.matches.filter((m) => localDay(m.utcDate, tz) === date).map(toMatch);
  },
  async getDetail(id) {
    const m = await get<FdMatch>(`/matches/${id}`, 60);
    const match = toMatch(m);
    const today = new Date().toISOString().slice(0, 10);
    const from = addDays(today, -200);
    const last = (teamId: number) =>
      get<{ matches: FdMatch[] }>(
        `/teams/${teamId}/matches?status=FINISHED&dateFrom=${from}&dateTo=${today}&limit=50`,
        3600,
      ).then((d) => d.matches.map(toMatch).sort(newestFirst).slice(0, 10));
    const [h2h, homeLast, awayLast] = await Promise.all([
      get<{ matches: FdMatch[] }>(`/matches/${id}/head2head?limit=10`, 3600).then((d) =>
        d.matches.map(toMatch).filter((x) => x.status === "FINISHED").sort(newestFirst),
      ),
      last(m.homeTeam.id),
      last(m.awayTeam.id),
    ]);
    return { match, h2h, homeLast, awayLast, notes: [] };
  },
};
