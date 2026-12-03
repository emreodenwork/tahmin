import type { Match, MatchStatus, Provider } from "../types";

// https://www.api-football.com — 1.200+ lig, ücretsiz pakette günde 100 istek.
// Tek istekte o günün dünyadaki tüm maçlarını döner, sonuç önbellekte tutulur.
const BASE = "https://v3.football.api-sports.io";

interface AfFixture {
  fixture: { id: number; date: string; status: { short: string } };
  league: { id: number; name: string; country: string; season: number };
  teams: {
    home: { id: number; name: string; logo?: string };
    away: { id: number; name: string; logo?: string };
  };
  goals: { home: number | null; away: number | null };
}

function mapStatus(s: string): MatchStatus {
  if (["FT", "AET", "PEN", "AWD", "WO"].includes(s)) return "FINISHED";
  if (["1H", "HT", "2H", "ET", "BT", "P", "LIVE", "INT", "SUSP"].includes(s)) return "LIVE";
  if (["PST", "CANC", "ABD"].includes(s)) return "POSTPONED";
  return "SCHEDULED";
}

function toMatch(f: AfFixture): Match {
  return {
    id: `af:${f.fixture.id}`,
    source: "API-Football",
    competition: f.league.name,
    country: f.league.country,
    utcDate: new Date(f.fixture.date).toISOString(),
    status: mapStatus(f.fixture.status.short),
    home: f.teams.home.name,
    away: f.teams.away.name,
    leagueId: String(f.league.id),
    season: String(f.league.season),
    homeId: String(f.teams.home.id),
    awayId: String(f.teams.away.id),
    homeLogo: f.teams.home.logo,
    awayLogo: f.teams.away.logo,
    homeScore: f.goals.home,
    awayScore: f.goals.away,
  };
}

async function get(params: string, path = "/fixtures", revalidate = 900): Promise<AfFixture[]> {
  const res = await fetch(`${BASE}${path}?${params}`, {
    headers: { "x-apisports-key": process.env.API_FOOTBALL_KEY! },
    next: { revalidate },
  });
  if (!res.ok) {
    const body = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 200);
    throw new Error(`API-Football ${res.status} ${body}`);
  }
  const data: { response: AfFixture[]; errors?: unknown } = await res.json();
  if (data.errors && Object.keys(data.errors as object).length) {
    throw new Error(`API-Football: ${JSON.stringify(data.errors)}`);
  }
  return data.response;
}

const finishedNewest = (list: AfFixture[]) =>
  list
    .map(toMatch)
    .filter((m) => m.status === "FINISHED")
    .sort((a, b) => b.utcDate.localeCompare(a.utcDate))
    .slice(0, 10);

export const apiFootball: Provider = {
  name: "API-Football",
  enabled: () => !!process.env.API_FOOTBALL_KEY,
  async getMatches(date, tz) {
    // Ücretsiz paket sadece dün/bugün/yarın tarihlerine izin veriyor: dışındaki günler için
    // boşuna istek harcamıyoruz (API_FOOTBALL_PAID=1 ile kaldırılır).
    const todayStr = new Date().toISOString().slice(0, 10);
    const near = Math.abs(Date.parse(date) - Date.parse(todayStr)) <= 86_400_000;
    if (!near && process.env.API_FOOTBALL_PAID !== "1") return [];
    // Günlük 100 istek sınırı: liste 15 dk önbellekte
    const ttl = 900;
    const list = await get(new URLSearchParams({ date, timezone: tz }).toString(), "/fixtures", ttl);
    return list.map(toMatch);
  },
  async getRecentPool(_date, today) {
    // Ücretsiz paket güncel sezonun geçmiş maçlarına erişemiyor ("try from 2022 to 2024"),
    // bu yüzden sadece ücretli pakette (API_FOOTBALL_PAID=1) form verisi buradan çekilir.
    if (process.env.API_FOOTBALL_PAID !== "1") return { pool: [], notes: [] };
    // Günde 100 istek sınırı yüzünden sadece seçili liglerin sezon maçlarını çekiyoruz
    // (lig başına tek istek, 6 saat önbellek; sadece o gün maçı olan ligler).
    // Varsayılan: 203 Süper Lig, 204 1. Lig, 206 Türkiye Kupası, 2 Şampiyonlar Ligi,
    // 3 Avrupa Ligi, 848 Konferans Ligi. Takım kimlikleri ortak olduğu için bir Türk takımının
    // lig ve Avrupa maçları birlikte son 5 maça girer.
    const allowed = new Set(
      (process.env.API_FOOTBALL_FORM_LEAGUES ?? "203,204,206,2,3,848")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );
    const leagues = new Map<string, string>();
    for (const m of today) {
      if (m.source === "API-Football" && m.leagueId && m.season && allowed.has(m.leagueId)) {
        leagues.set(m.leagueId, m.season);
      }
    }
    const notes: string[] = [];
    const lists = await Promise.all(
      [...leagues].map(([league, season]) =>
        get(`league=${league}&season=${season}&status=FT-AET-PEN`, "/fixtures", 6 * 3600).catch((e) => {
          notes.push(`API-Football lig ${league}: ${e instanceof Error ? e.message : e}`);
          return [] as AfFixture[];
        }),
      ),
    );
    return { pool: lists.flat().map(toMatch), notes };
  },
  async getDetail(id) {
    const [f] = await get(`id=${id}`, "/fixtures", 60);
    if (!f) throw new Error("Maç bulunamadı");
    const match = toMatch(f);
    const h = f.teams.home.id;
    const a = f.teams.away.id;
    const notes: string[] = [];
    const safe = (p: Promise<AfFixture[]>, what: string) =>
      p.catch((e) => {
        notes.push(`${what} alınamadı (${e instanceof Error ? e.message : e}). Ücretsiz paket bu sezonu kapsamıyor olabilir.`);
        return [] as AfFixture[];
      });
    const [h2h, homeLast, awayLast] = await Promise.all([
      safe(get(`h2h=${h}-${a}&last=10`, "/fixtures/headtohead", 21600), "Aralarındaki maçlar"),
      safe(get(`team=${h}&last=10`, "/fixtures", 21600), `${match.home} son maçları`),
      safe(get(`team=${a}&last=10`, "/fixtures", 21600), `${match.away} son maçları`),
    ]);
    return {
      match,
      h2h: finishedNewest(h2h),
      homeLast: finishedNewest(homeLast),
      awayLast: finishedNewest(awayLast),
      notes,
    };
  },
};
