import type { Match, Provider } from "./types";
import { DAY_START_HOUR, localHour } from "./dates";
import { footballData } from "./providers/footballData";
import { apiFootball } from "./providers/apiFootball";
import { theSportsDb } from "./providers/theSportsDb";
import { getOdds, type Odds } from "./providers/apiFootball";
import { demo } from "./providers/demo";
import { goalIndex, avgGoals, evaluate as evaluateRules, type Pick } from "./rules";
import { leagueContext, predictMarkets, side, toForm, toHit, MARKET_LABEL, type LeagueCtx, type Market, type Side } from "./model";

// Öncelik sırası: aynı maç birden çok kaynakta varsa ilk kaynaktaki kayıt kalır.
// TheSportsDB, API-Football'dan önce: Süper Lig ve Avrupa kupalarında son 5 maç verisi
// TheSportsDB'den geldiği için maçın da aynı kaynaktan (aynı takım kimlikleriyle) gelmesi gerekiyor.
const PROVIDERS: Provider[] = [footballData, theSportsDb, apiFootball];

function norm(s: string) {
  return s
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .replace(/\./g, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\b(fc|cf|sk|as|ac|afc|jk|fk|sc|spor kulubu)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

/** Aynı maçın farklı kaynaklardaki kayıtları: aynı başlama saati ve ev sahibi ya da deplasman adı tutuyor */
function dedupeKeys(m: Match) {
  const t = m.utcDate.slice(0, 16);
  return [`${t}|h:${norm(m.home).slice(0, 5)}`, `${t}|a:${norm(m.away).slice(0, 5)}`];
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
      const ks = dedupeKeys(m);
      if (ks.some((k) => seen.has(k))) continue;
      ks.forEach((k) => seen.add(k));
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

export interface Recommendation {
  id: Market;
  label: string;
  /** 0–100 */
  confidence: number;
  reasons: string[];
}

export interface HighlightPick extends Pick {
  match: Match;
  /** Bol gol endeksi 0–100 */
  goalIndex: number;
  /** Kullanılan maçlarda maç başı toplam gol ortalaması */
  avgGoals: number;
  /** Algoritmanın ana önerisi ve güveni; sıralama buna göre */
  rec: Recommendation;
  league: LeagueCtx | null;
  /** Ev sahibi iç saha / deplasman dış saha maçlarıyla mı değerlendirildi */
  venueOnly: { home: boolean; away: boolean };
  /** Eski kural seti (son 5 maç) — maç listesindeki rozetler için */
  rules: Pick["hits"];
  /** Piyasa oranı (API-Football, sadece Top öneriler ve yakın günler) */
  odds?: { bookmaker: string; rec?: number; values: Odds };
}

export interface HighlightsResult {
  picks: HighlightPick[];
  scanned: number;
  evaluated: number;
  notes: string[];
}

const SIGNAL_MIN = 70;
const OVER25_MIN = 60;

/** Bir maçı ağırlıklı modelle değerlendirir; yeterli veri yoksa null */
export function analyze(m: Match, allPool: Match[], byName?: (n: string) => string | undefined): HighlightPick | null {
  // Takım kimlikleri kaynağa özel: kimlikle arıyorsak sadece aynı kaynağın maçlarına bak
  const pool = m.homeId || m.awayId ? allPool.filter((x) => x.source === m.source) : allPool;
  let h = side(m.home, m.homeId, "home", pool, m.utcDate);
  let a = side(m.away, m.awayId, "away", pool, m.utcDate);
  // Türkiye maçlarında (ör. Türkiye Kupası) başka kaynaktaki veriyle takım adından eşleştir
  if ((!h || !a) && byName && /turkey|türkiye/i.test(m.country ?? "") && !YOUTH.test(m.home) && !YOUTH.test(m.away)) {
    const hn = byName(m.home);
    const an = byName(m.away);
    if (hn && an) {
      h = side(hn, undefined, "home", allPool, m.utcDate);
      a = side(an, undefined, "away", allPool, m.utcDate);
      if (h) h = { ...h, name: m.home };
      if (a) a = { ...a, name: m.away };
    }
  }
  if (!h || !a) return null;
  const league = leagueContext(m, pool);
  const preds = predictMarkets(h, a, league);
  const o25 = preds.find((p) => p.market === "over25");
  const o15 = preds.find((p) => p.market === "over15");
  const main = o25 && o25.confidence >= OVER25_MIN ? o25 : o15 ?? o25;
  if (!main) return null;
  const signals = preds
    .filter((p) => p.market !== main.market && !(main.market === "over25" && p.market === "over15") && p.confidence >= SIGNAL_MIN)
    .sort((x, y) => y.confidence - x.confidence)
    .map(toHit);
  const hf = toForm(h);
  const af = toForm(a);
  const rules = evaluateRules({ ...m, home: h.name, away: a.name }, [...h.list, ...a.list].map((x) => x))?.hits ?? [];
  return {
    matchId: m.id,
    match: m,
    hits: signals,
    rules,
    home: hf,
    away: af,
    goalIndex: goalIndex(hf, af),
    avgGoals: Math.round(avgGoals(hf, af) * 10) / 10,
    rec: { id: main.market, label: MARKET_LABEL[main.market].short, confidence: main.confidence, reasons: main.reasons },
    league,
    venueOnly: { home: h.venueOnly, away: a.venueOnly },
  };
}

export function sortPicks(picks: HighlightPick[]) {
  // En güvenliden en güvensize; eşitlikte 2.5 üst önerisi ve bol gol endeksi öne geçer
  return picks.sort(
    (a, b) =>
      b.rec.confidence - a.rec.confidence ||
      Number(b.rec.id === "over25") - Number(a.rec.id === "over25") ||
      b.goalIndex - a.goalIndex,
  );
}

/** Aktif kaynaklardan geçmiş maç havuzunu toplar */
export async function loadPool(date: string, today: Match[], demoMode: boolean, opts?: { historyDays?: number; always?: boolean }) {
  const providers = demoMode ? [demo] : PROVIDERS.filter((p) => p.enabled());
  const results = await Promise.allSettled(
    providers.map((p) => (p.getRecentPool ? p.getRecentPool(date, today, opts) : Promise.resolve({ pool: [], notes: [] }))),
  );
  const pool: Match[] = [];
  const notes: string[] = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled") {
      pool.push(...r.value.pool);
      notes.push(...r.value.notes);
    } else {
      notes.push(`${providers[i].name}: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`);
    }
  });
  return { pool, notes };
}

/** Günün tüm maçlarını modelden geçirir, en güvenliden en güvensize sıralar */
export async function getHighlights(date: string, tz: string): Promise<HighlightsResult> {
  const day = await getMatches(date, tz);
  const { pool, notes } = await loadPool(date, day.matches, day.demo);
  notes.unshift(...day.errors);
  const byName = nameIndex(pool);
  const picks: HighlightPick[] = [];
  for (const m of day.matches) {
    if (m.status === "POSTPONED") continue;
    const p = analyze(m, pool, byName);
    if (p) picks.push(p);
  }
  sortPicks(picks);
  await attachOdds(date, tz, picks.slice(0, ODDS_TOP), notes);
  // Yanıtı küçük tutmak için takım maç listelerini kısalt
  for (const p of picks) {
    p.home = { ...p.home, matches: p.home.matches.map(slim) };
    p.away = { ...p.away, matches: p.away.matches.map(slim) };
  }
  return { picks, scanned: day.matches.length, evaluated: picks.length, notes };
}

export function slim(m: Match): Match {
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
    htHome: m.htHome,
    htAway: m.htAway,
  };
}

const YOUTH = /\b(u\d{2}|res\.?|reserves?|ii|b|women|kadın|w)\b/i;

/**
 * Takım adını havuzdaki adla eşleştirir (kaynaklar arası). "Gençlerbirliği S.K." ile
 * "Gençlerbirliği" gibi farkları tolere eder; en az 5 harflik baştan ya da sondan eşleşme gerekir
 * ("Başakşehir" ↔ "İstanbul Başakşehir").
 */
export function nameIndex(pool: Match[]) {
  const names = new Map<string, string>();
  for (const m of pool) {
    names.set(norm(m.home), m.home);
    names.set(norm(m.away), m.away);
  }
  const keys = [...names.keys()];
  return (name: string): string | undefined => {
    const k = norm(name);
    if (k.length < 4) return undefined;
    const exact = names.get(k);
    if (exact) return exact;
    const cands = keys.filter((x) => x.length >= 5 && k.length >= 5 && (x.startsWith(k) || k.startsWith(x) || x.endsWith(k) || k.endsWith(x)));
    // Birden fazla aday varsa (ör. "Galatasaray" ve "Galatasaray U19") belirsiz say
    return cands.length === 1 ? names.get(cands[0]) : undefined;
  };
}

export type { Side };

const ODDS_TOP = 5;

/**
 * Top önerilere piyasa oranı ekler. Maçlar farklı kaynaklardan geldiği için API-Football'daki
 * karşılığı başlama saati ve takım adıyla bulunur. Ücretsiz paket sadece dün/bugün/yarın verir.
 */
async function attachOdds(date: string, tz: string, picks: HighlightPick[], notes: string[]) {
  if (!apiFootball.enabled() || !picks.length) return;
  let af: Match[];
  try {
    af = await apiFootball.getMatches(date, tz);
  } catch {
    return;
  }
  if (!af.length) return;
  const index = new Map<string, Match>();
  for (const m of af) for (const k of dedupeKeys(m)) index.set(k, m);
  let failed = false;
  await Promise.all(
    picks.map(async (p) => {
      const m = p.match.source === "API-Football" ? p.match : dedupeKeys(p.match).map((k) => index.get(k)).find(Boolean);
      if (!m) return;
      try {
        const o = await getOdds(m.id.replace(/^af:/, ""));
        if (!o) return;
        const rec = o[p.rec.id as keyof Odds] as number | undefined;
        p.odds = { bookmaker: o.bookmaker, rec, values: o };
      } catch (e) {
        if (!failed) notes.push(`Oranlar alınamadı: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200));
        failed = true;
      }
    }),
  );
}
