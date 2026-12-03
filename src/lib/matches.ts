import type { Match, Provider } from "./types";
import { DAY_START_HOUR, localHour } from "./dates";
import { footballData } from "./providers/footballData";
import { apiFootball } from "./providers/apiFootball";
import { theSportsDb } from "./providers/theSportsDb";
import { demo } from "./providers/demo";
import { evaluate, goalIndex, avgGoals, recommend, type Pick, type Recommendation } from "./rules";

// Öncelik sırası: aynı maç birden çok kaynakta varsa ilk kaynaktaki kayıt kalır.
// TheSportsDB, API-Football'dan önce: Süper Lig ve Avrupa kupalarında son 5 maç verisi
// TheSportsDB'den geldiği için maçın da aynı kaynaktan (aynı takım kimlikleriyle) gelmesi gerekiyor.
const PROVIDERS: Provider[] = [footballData, theSportsDb, apiFootball];

function norm(s: string) {
  return s
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\b(fc|cf|sk|as|ac|afc|jk|fk|sc|a\.s\.)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function dedupeKey(m: Match) {
  // Takım adları kaynaktan kaynağa değişebildiği için ev sahibinin ilk 5 harfi + saat
  return `${norm(m.home).slice(0, 5)}|${norm(m.away).slice(0, 5)}|${m.utcDate.slice(0, 13)}`;
}

export interface MatchesResult {
  matches: Match[];
  sources: string[];
  errors: string[];
  demo: boolean;
}

export async function getMatches(date: string, tz: string): Promise<MatchesResult> {
  const active = process.env.DEMO === "1" ? [] : PROVIDERS.filter((p) => p.enabled());
  if (active.length === 0) {
    const matches = (await demo.getMatches(date, tz))
      .filter((m) => localHour(m.utcDate, tz) >= DAY_START_HOUR)
      .sort((a, b) => a.utcDate.localeCompare(b.utcDate));
    return { matches, sources: ["Demo"], errors: [], demo: true };
  }
  const settled = await Promise.allSettled(active.map((p) => p.getMatches(date, tz)));
  const seen = new Set<string>();
  const matches: Match[] = [];
  const errors: string[] = [];
  settled.forEach((s, i) => {
    if (s.status === "rejected") {
      errors.push(`${active[i].name}: ${s.reason instanceof Error ? s.reason.message : String(s.reason)}`);
      return;
    }
    for (const m of s.value) {
      // Gece 00:00–10:00 arası maçlar güne dahil değil
      if (localHour(m.utcDate, tz) < DAY_START_HOUR) continue;
      const k = dedupeKey(m);
      if (seen.has(k)) continue;
      seen.add(k);
      matches.push(m);
    }
  });
  matches.sort((a, b) => a.utcDate.localeCompare(b.utcDate));
  return { matches, sources: active.map((p) => p.name), errors, demo: false };
}

const BY_PREFIX: Record<string, Provider> = {
  fd: footballData,
  af: apiFootball,
  tsdb: theSportsDb,
  demo,
};

export async function getMatchDetail(id: string) {
  const i = id.indexOf(":");
  const provider = BY_PREFIX[id.slice(0, i)];
  if (i < 0 || !provider?.getDetail) return null;
  if (provider !== demo && !provider.enabled()) return null;
  return provider.getDetail(id.slice(i + 1));
}

export interface HighlightPick extends Pick {
  match: Match;
  /** Kural sıralaması: en yüksek güven + birden fazla kural bonusu (kural yoksa 0) */
  score: number;
  /** Bol gol endeksi 0–100 */
  goalIndex: number;
  /** Son 5 maçlarda maç başı toplam gol ortalaması */
  avgGoals: number;
  /** Algoritmanın ana önerisi ve güveni; sıralama buna göre */
  rec: Recommendation;
}

export interface HighlightsResult {
  picks: HighlightPick[];
  scanned: number;
  evaluated: number;
  notes: string[];
}

/** Günün tüm maçlarını kural setinden geçirir, en güçlüden zayıfa sıralar */
export async function getHighlights(date: string, tz: string): Promise<HighlightsResult> {
  const day = await getMatches(date, tz);
  const notes = [...day.errors];
  const providers = day.demo ? [demo] : PROVIDERS.filter((p) => p.enabled());
  const pools = await Promise.allSettled(
    providers.map((p) => (p.getRecentPool ? p.getRecentPool(date, day.matches) : Promise.resolve({ pool: [], notes: [] }))),
  );
  const pool: Match[] = [];
  pools.forEach((r, i) => {
    if (r.status === "fulfilled") {
      pool.push(...r.value.pool);
      notes.push(...r.value.notes);
    } else {
      notes.push(`${providers[i].name}: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`);
    }
  });
  const picks: HighlightPick[] = [];
  for (const m of day.matches) {
    if (m.status === "POSTPONED") continue;
    const p = evaluate(m, pool);
    if (!p) continue;
    picks.push({
      ...p,
      match: m,
      score: p.hits.length ? p.hits[0].confidence + (p.hits.length - 1) * 2 : 0,
      goalIndex: goalIndex(p.home, p.away),
      avgGoals: Math.round(avgGoals(p.home, p.away) * 10) / 10,
      rec: recommend(p.home, p.away),
    });
  }
  const evaluated = picks.length;
  // En güvenliden en güvensize; eşitlikte 2.5 üst önerisi ve bol gol endeksi öne geçer
  picks.sort(
    (a, b) =>
      b.rec.confidence - a.rec.confidence ||
      Number(b.rec.id === "over25") - Number(a.rec.id === "over25") ||
      b.goalIndex - a.goalIndex,
  );
  // Yanıtı küçük tutmak için takım maç listelerini kısalt
  for (const p of picks) {
    p.home = { ...p.home, matches: p.home.matches.map(slim) };
    p.away = { ...p.away, matches: p.away.matches.map(slim) };
  }
  return { picks, scanned: day.matches.length, evaluated, notes };
}

function slim(m: Match): Match {
  return {
    id: m.id,
    source: m.source,
    competition: m.competition,
    utcDate: m.utcDate,
    status: m.status,
    home: m.home,
    away: m.away,
    homeScore: m.homeScore,
    awayScore: m.awayScore,
  };
}
