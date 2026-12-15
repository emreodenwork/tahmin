import type { Match, MatchStatus, Provider } from "../types";
import { localDay } from "../dates";

// https://www.thesportsdb.com — ücretsiz, gönüllü verisi. "123" herkese açık test anahtarıdır.
// THESPORTSDB_ENABLED=1 ile açılır. THESPORTSDB_LEAGUES virgülle lig kimlikleri
// (varsayılan 4339 = Süper Lig). Boş bırakılırsa günün tüm futbol maçları alınır.

interface TsdbEvent {
  idEvent: string;
  strTimestamp?: string;
  dateEvent: string;
  strTime?: string;
  strLeague: string;
  idLeague?: string;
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
  intRound?: string;
  strSeason?: string;
}

/** Varsayılan ligler: 4339 Süper Lig, 4481 Avrupa Ligi, 5071 Konferans Ligi */
const baseLeagues = () =>
  (process.env.THESPORTSDB_LEAGUES || "4339,4481,5071")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

/** Ek ligler (Hollanda Eerste Divisie, 2. Bundesliga): kimlikler ülke listesinden ada göre bulunur */
const EXTRA = [
  { country: "Netherlands", re: /eerste divisie/i },
  { country: "Germany", re: /2\.? ?bundesliga/i },
];
let extraCache: { at: number; ids: string[] } | undefined;
async function extraLeagues(): Promise<string[]> {
  if (process.env.THESPORTSDB_EXTRA === "0") return [];
  if (extraCache && Date.now() - extraCache.at < 6 * 3600_000) return extraCache.ids;
  const ids: string[] = [];
  for (const x of EXTRA) {
    try {
      const res = await queued(`search_all_leagues.php?c=${x.country}&s=Soccer`, 7 * 24 * 3600);
      if (!res.ok) continue;
      const j = (await res.json()) as { countries?: { idLeague?: string; strLeague?: string }[] | null };
      const f = (j.countries ?? []).find((l) => l.idLeague && l.strLeague && x.re.test(l.strLeague));
      if (f?.idLeague) ids.push(f.idLeague);
    } catch {}
  }
  if (ids.length) extraCache = { at: Date.now(), ids };
  return ids;
}
const leagues = async () => [...new Set([...baseLeagues(), ...(await extraLeagues())])];

/** 2026-12-03 → "2026-2027" (sezon Temmuz'da başlar) */
function seasonOf(date: string) {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  return m >= 7 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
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
    leagueId: e.idLeague,
    homeId: e.idHomeTeam,
    awayId: e.idAwayTeam,
    homeLogo: e.strHomeTeamBadge,
    awayLogo: e.strAwayTeamBadge,
    homeScore: num(e.intHomeScore),
    awayScore: num(e.intAwayScore),
  };
}

// Ücretsiz anahtar dakikada ~30 istek kabul ediyor: istekleri sıraya koyup aralık bırakıyoruz,
// 429 gelirse bir kez bekleyip yeniden deniyoruz. Önbellekten gelen yanıtlar beklemeye takılmaz.
let chain: Promise<unknown> = Promise.resolve();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function queued(path: string, revalidate: number): Promise<Response> {
  const run = async () => {
    const t0 = Date.now();
    let res = await fetch(`${BASE()}/${path}`, { next: { revalidate } });
    if (res.status === 429) {
      await sleep(6000);
      res = await fetch(`${BASE()}/${path}`, { next: { revalidate } });
    }
    // Ağdan geldiyse (önbellek değilse) bir sonraki istekten önce kısa ara
    if (Date.now() - t0 > 40) await sleep(2100);
    return res;
  };
  const p = chain.then(run);
  chain = p.catch(() => undefined);
  return p;
}

async function events(path: string, revalidate: number, field = "events"): Promise<TsdbEvent[]> {
  const res = await queued(path, revalidate);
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
  // Anahtarsız çalıştığı için varsayılan olarak açık; kapatmak için THESPORTSDB_ENABLED=0
  enabled: () => process.env.THESPORTSDB_ENABLED !== "0",
  async getMatches(date, tz) {
    // Yerel gün 10:00–24:00, Türkiye için UTC'de aynı güne düşüyor; tek gün yeterli
    const days = [date];
    const lgs = await leagues();
    const paths = days.flatMap((d) => lgs.map((l) => `eventsday.php?d=${d}&l=${l}`));
    const results = await Promise.all(paths.map((p) => events(p, 300).catch(() => [] as TsdbEvent[])));
    return results
      .flat()
      .filter((e) => localDay(toIso(e), tz) === date)
      .map(toMatch);
  },
  async getRecentPool(date, today, opts) {
    const weeks = Math.min(20, Math.ceil((opts?.historyDays ?? 90) / 7));
    // Lig başına son haftalar (round) tek tek çekilir. Geçmiş haftalar değişmediği için 24 saat önbellekte.
    const season = seasonOf(date);
    const ids = new Set(today.filter((m) => m.source === "TheSportsDB").map((m) => m.leagueId));
    const notes: string[] = [];
    const pool: Match[] = [];
    // Sunucusuz işlev 60 sn'de öldürülüyor; istekler sıralı ve aralıklı olduğundan bütçeyi aşarsak
    // eldeki haftalarla devam ederiz (en yeni haftalar önce çekilir, önbelleğe girenler sonraki sefere kalır).
    const t0 = Date.now();
    const BUDGET = 36_000;
    let cut = false;
    // Süper Lig her gün yüklenir: başka kaynaktan gelen maçlarda (ör. API-Football'daki
    // Türkiye Kupası) Süper Lig takımlarının formu takım adıyla eşleştirilir.
    const ALWAYS = "4339";
    for (const l of await leagues()) {
      let round = 0;
      if (ids.has(l)) {
        const dayEvents = await events(`eventsday.php?d=${date}&l=${l}`, 300).catch(() => [] as TsdbEvent[]);
        round = Number(dayEvents[0]?.intRound);
      } else if (l === ALWAYS) {
        // Son oynanan hafta + 1 (eventspastleague ücretsiz anahtarla son 15 maçı verir)
        const past = await events(`eventspastleague.php?id=${l}`, 3600).catch(() => [] as TsdbEvent[]);
        const last = Math.max(0, ...past.filter((e) => toIso(e) < date + "T23:59").map((e) => Number(e.intRound) || 0));
        round = last ? last + 1 : 0;
      }
      if (!round) continue;
      for (let r = round - 1; r >= Math.max(1, round - weeks); r--) {
        if (Date.now() - t0 > BUDGET) {
          cut = true;
          break;
        }
        try {
          // Bitmiş haftalar değişmez: son 2 hafta 1 gün, öncekiler 7 gün önbellekte
          const ev = await events(`eventsround.php?id=${l}&r=${r}&s=${season}`, r >= round - 2 ? 24 * 3600 : 7 * 24 * 3600);
          pool.push(...ev.map(toMatch));
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          const name = l === "4339" ? "Süper Lig" : l === "4481" ? "Avrupa Ligi" : l === "5071" ? "Konferans Ligi" : `Lig ${l}`;
          notes.push(
            msg.includes("429")
              ? `${name} geçmiş verisi şu an alınamadı (ücretsiz kaynağın istek sınırı). Birkaç dakika sonra sayfayı yenile; alınan haftalar 24 saat saklanıyor.`
              : `${name}: ${msg}`,
          );
          break;
        }
      }
    }
    if (cut) notes.push("TheSportsDB geçmiş verisinin bir kısmı süre sınırı yüzünden alınamadı; sayfayı yenileyince tamamlanır.");
    return { pool, notes };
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
