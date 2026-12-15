import { isHidden } from "@/data/hiddenMatches";
import type { Match, Provider } from "./types";
import { DAY_START_HOUR, localDay, localHour } from "./dates";
import { footballData } from "./providers/footballData";
import { apiFootball } from "./providers/apiFootball";
import { theSportsDb } from "./providers/theSportsDb";
import { getOdds, type Odds } from "./providers/apiFootball";
import { demo } from "./providers/demo";
import { espn, espnOdds } from "./providers/espn";
import { calibrate, loadCalibration, type Calibration } from "./calibration";
import { oddsApiEnabled, oddsForDay, findOdds, estimateOver } from "./providers/oddsApi";
import { mergePicks, storeEnabled } from "./store";
import { settledOutcome } from "./ruleOutcome";
import { TRACK_START } from "./trackStart";
import { goalIndex, avgGoals, evaluate as evaluateRules, type Pick } from "./rules";
import { leagueContext, predictMarkets, side, toForm, toHit, MARKET_LABEL, type LeagueCtx, type Market, type Side } from "./model";

// Öncelik sırası: aynı maç birden çok kaynakta varsa ilk kaynaktaki kayıt kalır.
// TheSportsDB, API-Football'dan önce: Süper Lig ve Avrupa kupalarında son 5 maç verisi
// TheSportsDB'den geldiği için maçın da aynı kaynaktan (aynı takım kimlikleriyle) gelmesi gerekiyor.
const PROVIDERS: Provider[] = [footballData, theSportsDb, espn, apiFootball];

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
  const distinctive = [...words(m.home), ...words(m.away)].filter((w) => w.length >= 4 && !COMMON.test(w));
  return [`${t}|h:${norm(m.home).slice(0, 5)}`, `${t}|a:${norm(m.away).slice(0, 5)}`, ...distinctive.map((w) => `${t}|w:${w}`)];
}
// Birçok kulüpte geçen, tek başına maçı ayırt etmeyen kelimeler
const COMMON = /^(united|city|real|sporting|athletic|atletico|inter|club|dinamo|dynamo|olympique|racing|town|rovers|wanderers|hotspur|albion|county|calcio|sport|spor|istanbul|deportivo|borussia|stade|union|lions)$/;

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
      if (isHidden(date, m.home, m.away)) continue;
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
  espn,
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
  /** Kalibrasyondan önceki ham güven */
  raw?: number;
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
  /** %70 altındaki diğer tahminler (bilgi amaçlı) */
  others?: { id: Market; short: string; confidence: number }[];
  league: LeagueCtx | null;
  /** Ev sahibi iç saha / deplasman dış saha maçlarıyla mı değerlendirildi */
  venueOnly: { home: boolean; away: boolean };
  /** Eski kural seti (son 5 maç) — maç listesindeki rozetler için */
  rules: Pick["hits"];
  /** Piyasa oranı (API-Football, sadece Top öneriler ve yakın günler) */
  odds?: { bookmaker: string; rec?: number; est?: boolean; values: Odds; line?: number; overLine?: number };
}

export interface HighlightsResult {
  picks: HighlightPick[];
  scanned: number;
  evaluated: number;
  notes: string[];
  /** Kalibrasyonda kullanılan sonuçlanmış tahmin sayısı */
  calibrated?: number;
}

const SIGNAL_MIN = MIN_PICK;
import { MIN_PICK } from "./matchesClient";

/** Bir maçı ağırlıklı modelle değerlendirir; yeterli veri yoksa null */
export function analyze(m: Match, allPool: Match[], byName?: (n: string, country?: string) => string | undefined, cal?: Calibration | null): HighlightPick | null {
  // Takım kimlikleri kaynağa özel: kimlikle arıyorsak sadece aynı kaynağın maçlarına bak
  const pool = m.homeId || m.awayId ? allPool.filter((x) => x.source === m.source) : allPool;
  let h = side(m.home, m.homeId, "home", pool, m.utcDate);
  let a = side(m.away, m.awayId, "away", pool, m.utcDate);
  // Kupa maçları gibi başka kaynaktan gelen maçlarda takımları adından eşleştir (altyapı takımları hariç)
  if ((!h || !a) && byName && !YOUTH.test(m.home) && !YOUTH.test(m.away)) {
    const hn = byName(m.home, m.country);
    const an = byName(m.away, m.country);
    if (hn && an) {
      h = side(hn, undefined, "home", allPool, m.utcDate);
      a = side(an, undefined, "away", allPool, m.utcDate);
      if (h) h = { ...h, name: m.home };
      if (a) a = { ...a, name: m.away };
    }
  }
  if (!h || !a) return null;
  const league = leagueContext(m, pool);
  // Karnedeki gerçek sonuçlara göre düzeltilmiş güven (ham değer raw'da kalır)
  const preds = predictMarkets(h, a, league).map((p) => ({ ...p, raw: p.confidence, confidence: calibrate(cal, p.market, p.confidence) }));
  // Ana öneri: en güvenilen tahmin (eşitlikte gol pazarları önde)
  const PRI: Market[] = ["over15", "over25", "btts", "ht05", "homeWin", "awayWin", "homeOver15", "awayOver15", "homeHt05", "awayHt05"];
  const main = [...preds].sort((x, y) => y.confidence - x.confidence || PRI.indexOf(x.market) - PRI.indexOf(y.market))[0];
  if (!main) return null;
  const signals = preds
    .filter((p) => p.market !== main.market && p.confidence >= SIGNAL_MIN)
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
    rec: { id: main.market, label: MARKET_LABEL[main.market].short, confidence: main.confidence, raw: main.raw, reasons: main.reasons },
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
  const pool: Match[] = [];
  const notes: string[] = [];
  // Bir kaynak takılırsa diğerlerinin verisiyle devam et (işlev 60 sn'de ölüyor)
  const DEADLINE = 50_000;
  await Promise.all(
    providers.map(async (p) => {
      if (!p.getRecentPool) return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const r = await Promise.race([
          p.getRecentPool(date, today, opts),
          new Promise<never>((_, rej) => {
            timer = setTimeout(() => rej(new Error("zaman aşımı")), DEADLINE);
          }),
        ]);
        pool.push(...r.pool);
        notes.push(...r.notes);
      } catch (e) {
        notes.push(`${p.name}: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        clearTimeout(timer);
      }
    }),
  );
  return { pool, notes };
}

/** Günün tüm maçlarını modelden geçirir, en güvenliden en güvensize sıralar */
export async function getHighlights(date: string, tz: string, opts: { store?: boolean } = {}): Promise<HighlightsResult> {
  const day = await getMatches(date, tz);
  const { pool, notes } = await loadPool(date, day.matches, day.demo);
  notes.unshift(...day.errors);
  const byName = nameIndex(pool);
  const cal = day.demo ? null : await loadCalibration().catch(() => null);
  const picks: HighlightPick[] = [];
  for (const m of day.matches) {
    if (m.status === "POSTPONED") continue;
    const p = analyze(m, pool, byName, cal);
    if (p) picks.push(p);
  }
  sortPicks(picks);
  await attachOdds(date, tz, picks, notes);
  // Verilen Top 10'u sunucuda kalıcı sakla (karne bunlardan sayılır, kaynak düşse de kaybolmaz)
  if (opts.store !== false && !day.demo && storeEnabled() && date >= TRACK_START && date <= localDay(new Date(), tz)) {
    await mergePicks(
      date,
      picks.filter((p) => p.rec.confidence >= MIN_PICK).slice(0, 10).map((p) => {
        const ok = settledOutcome(p.rec.id, p.match);
        return {
          matchId: p.matchId,
          home: p.match.home,
          away: p.match.away,
          competition: p.match.competition,
          utcDate: p.match.utcDate,
          market: p.rec.id,
          label: p.rec.label,
          confidence: p.rec.confidence,
          raw: p.rec.raw,
          odds: p.odds?.rec,
          ...(p.odds?.est ? { oddsEst: true } : {}),
          signals: p.hits.map((h) => ({ market: h.id as Market, label: h.short, confidence: h.confidence, raw: h.raw })),
          ...(ok != null && p.match.status === "FINISHED" ? { ok, score: `${p.match.homeScore}-${p.match.awayScore}` } : {}),
        };
      }),
    ).catch(() => undefined);
  }
  // Yanıtı küçük tutmak için takım maç listelerini kısalt
  for (const p of picks) {
    p.home = { ...p.home, matches: p.home.matches.map(slim) };
    p.away = { ...p.away, matches: p.away.matches.map(slim) };
  }
  return { picks, scanned: day.matches.length, evaluated: picks.length, notes, calibrated: cal?.n ?? 0 };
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

const YOUTH = /\b(u\d{2}|res\.?|reserves?|ii|b|women|kadın|w|castilla|atl[eé]tic|primavera|jong)\b/i;

/** Takım adının kelimeleri (küçük harf, aksansız, "FC", "SK" gibi ekler atılmış) */
function words(s: string): string[] {
  return s
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .replace(/\./g, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !/^(fc|cf|sk|as|ac|afc|jk|fk|sc|cd|ud|ss|us|sv|vfb|calcio|club|de|del)$/.test(w));
}

/**
 * Takım adını havuzdaki adla eşleştirir (kaynaklar arası, ör. API-Football'daki kupa maçları).
 * Kısa adın bütün kelimeleri uzun adda geçmeli: "Başakşehir" ↔ "İstanbul Başakşehir" eşleşir,
 * "Atlético Paso" ↔ "Atleti" eşleşmez. Birden fazla aday varsa eşleştirme yapılmaz.
 */
export function nameIndex(pool: Match[]) {
  const names = new Map<string, { name: string; words: string[]; countries: Set<string> }>();
  for (const m of pool) {
    for (const n of [m.home, m.away]) {
      const w = words(n);
      if (!w.length) continue;
      const k = w.join(" ");
      if (!names.has(k)) names.set(k, { name: n, words: w, countries: new Set() });
      if (m.country) names.get(k)!.countries.add(m.country);
    }
  }
  const all = [...names.values()];
  // Ülkesi bilinen maçta aday da aynı ülkede oynamış olmalı ("Inter Miami" ≠ "Inter")
  const sameCountry = (c: { countries: Set<string> }, country?: string) =>
    !country || /world|europe|international/i.test(country) || c.countries.size === 0 || c.countries.has(country);
  return (name: string, country?: string): string | undefined => {
    const w = words(name);
    if (!w.length || w.join("").length < 4) return undefined;
    const exact = names.get(w.join(" "));
    if (exact) return sameCountry(exact, country) ? exact.name : undefined;
    const subset = (a: string[], b: string[]) => a.every((x) => b.includes(x));
    const cands = all.filter((c) => {
      if (!sameCountry(c, country)) return false;
      const [short, long] = c.words.length <= w.length ? [c.words, w] : [w, c.words];
      return short.join("").length >= 5 && subset(short, long);
    });
    return cands.length === 1 ? cands[0].name : undefined;
  };
}

export type { Side };

const ODDS_TOP = 5;

/**
 * Top önerilere piyasa oranı ekler. Maçlar farklı kaynaklardan geldiği için API-Football'daki
 * karşılığı başlama saati ve takım adıyla bulunur. Ücretsiz paket sadece dün/bugün/yarın verir.
 */
async function attachOdds(date: string, tz: string, picks: HighlightPick[], notes: string[]) {
  if (!picks.length) return;
  // 0) The Odds API (anahtar varsa): bürolar ortalaması, MS 1/2 ve alt/üst
  if (oddsApiEnabled()) {
    try {
      const dates = [...new Set(picks.map((p) => p.match.utcDate.slice(0, 10)))];
      const events = (await Promise.all(dates.map((d) => oddsForDay(d)))).flat();
      for (const p of picks) {
        const e = findOdds(p.match, events);
        if (!e) continue;
        const v: Odds = { bookmaker: `${e.books} büro ort.`, over15: e.totals["1.5"]?.over, over25: e.totals["2.5"]?.over };
        const map: Partial<Record<Market, number | undefined>> = {
          over15: v.over15,
          over25: v.over25,
          homeWin: e.h2h?.home,
          awayWin: e.h2h?.away,
        };
        let rec = map[p.rec.id];
        let est = false;
        if (rec == null && (p.rec.id === "over15" || p.rec.id === "over25" || p.rec.id === "ht05")) {
          rec = estimateOver(e, p.rec.id === "over25" ? 2.5 : p.rec.id === "over15" ? 1.5 : 0.5, p.rec.id === "ht05");
          est = rec != null;
        }
        const line = e.totals["2.5"] ? 2.5 : Number(Object.keys(e.totals)[0]) || undefined;
        p.odds = { bookmaker: v.bookmaker, rec, est, values: v, line, overLine: line ? e.totals[String(line)]?.over : undefined };
      }
    } catch (err) {
      notes.push(`Oranlar alınamadı: ${err instanceof Error ? err.message : String(err)}`.slice(0, 160));
    }
  }
  // 1) ESPN (ücretsiz): DraftKings'in ana alt/üst çizgisi. Çizgi önerinin pazarıyla aynıysa oran eklenir.
  if (espn.enabled()) {
    try {
      const em = await espn.getMatches(date, tz);
      const index = new Map<string, Match>();
      for (const m of em) for (const k of dedupeKeys(m)) index.set(k, m);
      for (const p of picks) {
        const m = p.match.source === "ESPN" ? p.match : dedupeKeys(p.match).map((k) => index.get(k)).find(Boolean);
        const o = m && espnOdds(m.id);
        if (!o?.over || (p.odds?.rec && !p.odds.est)) continue;
        if (p.odds?.est && !((o.line === 2.5 && p.rec.id === "over25") || (o.line === 1.5 && p.rec.id === "over15"))) continue;
        const market = o.line === 2.5 ? "over25" : o.line === 1.5 ? "over15" : null;
        const values: Odds = { bookmaker: o.bookmaker, ...(market ? { [market]: o.over } : {}) };
        p.odds = { bookmaker: o.bookmaker, rec: market === p.rec.id ? o.over : undefined, values, line: o.line, overLine: o.over };
      }
    } catch {
      /* oran yoksa kartlar oransız görünür */
    }
  }
  // 2) API-Football (anahtar varsa ve hesap açıksa) eksik kalanlar için
  const rest = picks.slice(0, ODDS_TOP).filter((p) => !p.odds?.rec);
  if (!apiFootball.enabled() || !rest.length) return;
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
    rest.map(async (p) => {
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
