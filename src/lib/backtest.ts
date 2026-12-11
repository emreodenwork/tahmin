import type { Match } from "./types";
import { addDays, localDay, localHour, DAY_START_HOUR } from "./dates";
import { analyze, getMatchDetail, getMatches, loadPool, nameIndex, sortPicks, type HighlightPick } from "./matches";
import { demo } from "./providers/demo";
import { settledOutcome as ruleOutcome } from "./ruleOutcome";
import { MARKET_LABEL, type Market } from "./model";
import { isHidden } from "@/data/hiddenMatches";
import { MANUAL_PICKS } from "@/data/manualPicks";
import { readPicks, writePicks, storeEnabled } from "./store";
import { MIN_PICK } from "./matchesClient";
import { loadBook } from "./kasa";
import { loadCalibration } from "./calibration";

// Başarı karnesi: son N günün maçlarını, her maçtan ÖNCEKİ veriyle yeniden değerlendirip
// önerilerin tutup tutmadığını sayar (geriye dönük test). Sunucuda kayıt tutmaya gerek kalmaz.

export interface Tally {
  n: number;
  hit: number;
}

export interface KarneResult {
  /** Model kaç sonuçlanmış tahminle kalibre edildi */
  calibrated?: number;
  days: number;
  from: string;
  to: string;
  top10: Tally;
  allRecs: Tally;
  byMarket: { market: Market; label: string; top10: Tally; all: Tally }[];
  signals: { market: Market; label: string; all: Tally }[];
  /** Karne tablosu: önerilen (ana) tahminler, yeniden eskiye */
  rows: KarneRow[];
  /** Top 10 maçlarında verilen bütün öneriler (ana öneri + sinyaller), pazara göre */
  markets: { market: Market; label: string; t: Tally }[];
  byBand: { band: string; all: Tally }[];
  daily: { date: string; top10: Tally }[];
  best: { date: string; text: string; ok: boolean }[];
  /** Kasa simülasyonu için gün gün Top 10 (eskiden yeniye) */
  picksByDay: { date: string; picks: { market: Market; confidence: number; ok: boolean; text: string }[] }[];
  /** Top 10'da olup sonucu henüz belli olmayan öneriler (bugün/dün) */
  pending: { date: string; text: string; confidence: number; live: boolean }[];
  notes: string[];
  demo: boolean;
}

export interface KarneRow {
  date: string;
  utcDate: string;
  home: string;
  away: string;
  competition: string;
  label: string;
  confidence: number;
  odds?: number;
  oddsEst?: boolean;
  score?: string;
  live?: boolean;
  /** Kasada oynandıysa: basılan ve oran */
  played?: { stake: number; odds: number };
  /** true tuttu, false tutmadı, null bekliyor */
  ok: boolean | null;
}

const BANDS: [number, number][] = [
  [90, 101],
  [80, 90],
  [70, 80],
  [60, 70],
  [0, 60],
];

const add = (t: Tally, ok: boolean) => {
  t.n++;
  if (ok) t.hit++;
};

// Karne ve kasa TRACK_START'tan itibaren sayılır (EMRE: "verileri sıfırla, bugünkü maçlarla başlasın")
import { TRACK_START } from "./trackStart";
export { TRACK_START };

export async function getKarne(tz: string, maxDays = 30): Promise<KarneResult> {
  const today = localDay(new Date(), tz);
  // Bugün dahil, en eski TRACK_START; yeniden eskiye
  const dates: string[] = [];
  for (let d = today; d >= TRACK_START && dates.length < maxDays; d = addDays(d, -1)) dates.push(d);
  const days = dates.length;
  const demoMode =
    process.env.DEMO === "1" ||
    !(process.env.FOOTBALL_DATA_KEY || process.env.API_FOOTBALL_KEY || process.env.THESPORTSDB_ENABLED !== "0");

  let pool: Match[] = [];
  let notes: string[] = [];
  const dayMatches = new Map<string, Match[]>();
  if (demoMode) {
    for (const d of dates) {
      const ms = (await demo.getMatches(d, tz)).filter((m) => d === today || m.status === "FINISHED");
      dayMatches.set(d, ms);
      const r = await demo.getRecentPool!(d, ms);
      pool.push(...r.pool);
    }
  } else {
    const r = await loadPool(today, [], false, { historyDays: days + 90, always: true });
    pool = r.pool;
    notes = r.notes;
    for (const m of pool) {
      if (m.status !== "FINISHED" || localHour(m.utcDate, tz) < DAY_START_HOUR) continue;
      const d = localDay(m.utcDate, tz);
      if (!dates.includes(d) || isHidden(d, m.home, m.away)) continue;
      if (!dayMatches.has(d)) dayMatches.set(d, []);
      const list = dayMatches.get(d)!;
      // Aynı maç iki kaynakta varsa bir kez say
      if (!list.some((x) => x.utcDate === m.utcDate && (x.home === m.home || x.away === m.away))) list.push(m);
    }
    // Bugün ve dün: sıralama ana sayfadaki gibi günün bütün maçlarıyla yapılır, sadece bitenler sayılır.
    // Gece yarısını geçen maçlar (ör. 23:00 başlayan) havuz önbelleği yenilenmeden de hemen işlenir.
    for (const d of [today, addDays(today, -1)].filter((x) => dates.includes(x))) {
      try {
        const live = (await getMatches(d, tz)).matches.filter((m) => m.status !== "POSTPONED");
        if (live.length) dayMatches.set(d, live);
      } catch {
        /* havuzdaki bitenlerle devam */
      }
    }
  }

  const byName = nameIndex(pool);
  const cal = demoMode ? null : await loadCalibration().catch(() => null);
  const res: KarneResult = {
    days,
    from: dates[dates.length - 1] ?? today,
    to: dates[0] ?? today,
    top10: { n: 0, hit: 0 },
    allRecs: { n: 0, hit: 0 },
    byMarket: [],
    signals: [],
    markets: [],
    rows: [],
    byBand: BANDS.map(([lo, hi]) => ({ band: hi > 100 ? `%${lo}+` : lo === 0 ? `%60 altı` : `%${lo}–${hi - 1}`, all: { n: 0, hit: 0 } })),
    daily: [],
    best: [],
    picksByDay: [],
    pending: [],
    notes,
    demo: demoMode,
    calibrated: cal?.n ?? 0,
  };
  const marketMap = new Map<Market, { top10: Tally; all: Tally }>();
  const signalMap = new Map<Market, Tally>();
  const recMap = new Map<Market, Tally>();
  const rec = (k: Market, ok: boolean) => {
    if (!recMap.has(k)) recMap.set(k, { n: 0, hit: 0 });
    add(recMap.get(k)!, ok);
  };
  const mk = (k: Market) => {
    if (!marketMap.has(k)) marketMap.set(k, { top10: { n: 0, hit: 0 }, all: { n: 0, hit: 0 } });
    return marketMap.get(k)!;
  };

  for (const d of dates) {
    const ms = dayMatches.get(d) ?? [];
    const picks: HighlightPick[] = [];
    for (const m of ms) {
      const p = analyze(m, pool, byName, cal);
      if (p) picks.push(p);
    }
    sortPicks(picks);
    // Sunucuda o güne ait verilmiş öneriler kayıtlıysa Top 10 sayımı onlardan yapılır
    const stored = demoMode ? [] : await readPicks(d);
    const useStored = stored.length > 0;
    const day: Tally = { n: 0, hit: 0 };
    const dayPicks: KarneResult["picksByDay"][number]["picks"] = [];
    const top = picks.filter((p) => p.rec.confidence >= MIN_PICK).slice(0, 10);
    picks.forEach((p) => {
      const i = top.includes(p) ? top.indexOf(p) : 99;
      if (i < 10 && !useStored)
        res.rows.push({
          date: d,
          utcDate: p.match.utcDate,
          home: p.match.home,
          away: p.match.away,
          competition: p.match.competition,
          label: p.rec.label,
          confidence: p.rec.confidence,
          score: p.match.homeScore != null && p.match.status !== "SCHEDULED" ? `${p.match.homeScore}-${p.match.awayScore}` : undefined,
          live: p.match.status === "LIVE",
          ok: ruleOutcome(p.rec.id, p.match),
        });
      const ok = ruleOutcome(p.rec.id, p.match);
      if (ok != null) {
        add(res.allRecs, ok);
        add(mk(p.rec.id).all, ok);
        const band = res.byBand[BANDS.findIndex(([lo, hi]) => p.rec.confidence >= lo && p.rec.confidence < hi)];
        if (band) add(band.all, ok);
        if (i < 10 && !useStored) {
          dayPicks.push({ market: p.rec.id, confidence: p.rec.confidence, ok, text: `${p.match.home} – ${p.match.away}: ${p.rec.label} (${p.match.status === "LIVE" ? "canlı" : "MS"} ${p.match.homeScore}-${p.match.awayScore})` });
          add(res.top10, ok);
          add(mk(p.rec.id).top10, ok);
          add(day, ok);
          rec(p.rec.id, ok);
        }
        if (i === 0 && !useStored) res.best.push({ date: d, text: `${p.match.home} – ${p.match.away}: ${p.rec.label} %${p.rec.confidence} (MS ${p.match.homeScore}-${p.match.awayScore})`, ok });
      }
      if (ok == null && i < 10 && !useStored && p.match.status !== "FINISHED")
        res.pending.push({
          date: d,
          text: `${p.match.home} – ${p.match.away}: ${p.rec.label}${p.match.status === "LIVE" ? ` (canlı ${p.match.homeScore}-${p.match.awayScore})` : ""}`,
          confidence: p.rec.confidence,
          live: p.match.status === "LIVE",
        });
      for (const h of p.hits) {
        const o = ruleOutcome(h.id, p.match);
        if (o == null) continue;
        if (i < 10 && !useStored) rec(h.id as Market, o);
        const k = h.id as Market;
        if (!signalMap.has(k)) signalMap.set(k, { n: 0, hit: 0 });
        add(signalMap.get(k)!, o);
      }
    });
    if (useStored) {
      let dirty = false;
      const sorted = [...stored].filter((x) => x.confidence >= MIN_PICK).sort((a, b) => b.confidence - a.confidence);
      const norm = (x: string) => x.toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/[^a-z0-9]/g, "");
      const same = (a: string, b: string) => {
        const x = norm(a), y = norm(b);
        return !!x && !!y && (x.startsWith(y.slice(0, 5)) || y.startsWith(x.slice(0, 5)));
      };
      // Önce kimlikle; olmazsa aynı saatte aynı takımlarla (maç başka kaynaktan gelmiş olabilir)
      const findMatch = (sp: (typeof sorted)[number]) =>
        ms.find((x) => x.id === sp.matchId) ??
        ms.find((x) => Math.abs(Date.parse(x.utcDate) - Date.parse(sp.utcDate)) < 3 * 3600_000 && (same(x.home, sp.home) || same(x.away, sp.away)));
      // Listede sonucu bulunamayanları (eski gün, kupa maçı, İY skoru eksik) kaynağından paralel sor
      const details = new Map<string, Match | undefined>();
      await Promise.all(
        sorted
          .filter((sp) => sp.ok == null && Date.parse(sp.utcDate) < Date.now() - 100 * 60_000)
          .filter((sp) => {
            const m = findMatch(sp);
            return !m || ruleOutcome(sp.market, m) == null;
          })
          .map(async (sp) => details.set(sp.matchId, (await getMatchDetail(sp.matchId).catch(() => null))?.match ?? undefined)),
      );
      for (const sp of sorted) {
        let m = findMatch(sp);
        const dm = details.get(sp.matchId);
        if (dm && (!m || (ruleOutcome(sp.market, m) == null && ruleOutcome(sp.market, dm) != null))) m = dm;
        let ok: boolean | null = m ? ruleOutcome(sp.market, m) : null;
        if (ok != null && m) {
          const score = `${m.homeScore}-${m.awayScore}`;
          if (m.status === "FINISHED" && (sp.ok !== ok || sp.score !== score)) {
            sp.ok = ok;
            sp.score = score;
            dirty = true;
          }
        }
        ok ??= sp.ok ?? null;
        const live = m?.status === "LIVE";
        res.rows.push({
          date: d,
          utcDate: sp.utcDate,
          home: sp.home,
          away: sp.away,
          competition: sp.competition,
          label: sp.label,
          confidence: sp.confidence,
          odds: sp.odds,
          oddsEst: sp.oddsEst,
          score: m && m.homeScore != null && m.status !== "SCHEDULED" ? `${m.homeScore}-${m.awayScore}` : sp.score,
          live,
          ok,
        });
        const sc = live ? `canlı ${m!.homeScore}-${m!.awayScore}` : sp.score ? `MS ${sp.score}` : "";
        const text = `${sp.home} – ${sp.away}: ${sp.label}${sc ? ` (${sc})` : ""}`;
        if (ok == null) {
          res.pending.push({ date: d, text, confidence: sp.confidence, live });
          continue;
        }
        dayPicks.push({ market: sp.market, confidence: sp.confidence, ok, text });
        add(res.top10, ok);
        add(mk(sp.market).top10, ok);
        add(day, ok);
        rec(sp.market, ok);
        for (const sg of (sp.signals ?? []).filter((x) => x.confidence >= MIN_PICK)) {
          const o = m ? ruleOutcome(sg.market, m) : null;
          if (o != null && m?.status === "FINISHED" && sg.ok !== o) {
            sg.ok = o;
            dirty = true;
          }
          const so = o ?? sg.ok;
          if (so != null) rec(sg.market, so);
        }
        if (!res.best.some((b) => b.date === d)) res.best.push({ date: d, text: `${text} %${sp.confidence}`, ok });
      }
      if (dirty) await writePicks(d, stored);
    }
    if (day.n) res.daily.push({ date: d, top10: day });
    if (dayPicks.length) res.picksByDay.unshift({ date: d, picks: dayPicks });
  }
  // Kaynağı düşmüş ama verilmiş öneriler (elle girilen sonuçlarla)
  for (const mp of MANUAL_PICKS) {
    if (!dates.includes(mp.date) || res.demo) continue;
    const text = `${mp.home} – ${mp.away}: ${mp.label} (MS ${mp.score})`;
    let day = res.picksByDay.find((d) => d.date === mp.date);
    const manualRow: KarneRow = { date: mp.date, utcDate: `${mp.date}T20:00:00Z`, home: mp.home, away: mp.away, competition: "Coppa Italia", label: mp.label, confidence: mp.confidence, score: mp.score, ok: mp.ok };
    // Aynı maç sonradan hesaplanmışsa, o gün gerçekten verilen öneri geçerli
    const dup = res.rows.findIndex((r) => r.date === mp.date && r.home.startsWith(mp.home.slice(0, 5)) && r.away.startsWith(mp.away.slice(0, 5)));
    if (dup >= 0) {
      res.rows[dup] = { ...manualRow, utcDate: res.rows[dup].utcDate, competition: res.rows[dup].competition };
      continue;
    }
    if (day?.picks.some((p) => p.text.startsWith(`${mp.home} – ${mp.away}`))) continue;
    if (!day) {
      day = { date: mp.date, picks: [] };
      res.picksByDay.push(day);
      res.picksByDay.sort((a, b) => a.date.localeCompare(b.date));
    }
    day.picks.push({ market: mp.market, confidence: mp.confidence, ok: mp.ok, text });
    res.rows.push(manualRow);
    day.picks.sort((a, b) => b.confidence - a.confidence);
    add(res.top10, mp.ok);
    rec(mp.market, mp.ok);
    add(res.allRecs, mp.ok);
    add(mk(mp.market).top10, mp.ok);
    add(mk(mp.market).all, mp.ok);
    const band = res.byBand[BANDS.findIndex(([lo, hi]) => mp.confidence >= lo && mp.confidence < hi)];
    if (band) add(band.all, mp.ok);
    let dly = res.daily.find((d) => d.date === mp.date);
    if (!dly) {
      dly = { date: mp.date, top10: { n: 0, hit: 0 } };
      res.daily.push(dly);
      res.daily.sort((a, b) => b.date.localeCompare(a.date));
    }
    add(dly.top10, mp.ok);
    if (!res.best.some((b) => b.date === mp.date)) res.best.push({ date: mp.date, text, ok: mp.ok });
  }
  // Kasada oynananları işaretle
  if (!res.demo && storeEnabled()) {
    try {
      const book = await loadBook();
      const norm = (x: string) => x.toLocaleLowerCase("tr").normalize("NFD").replace(/[^a-z0-9]/g, "");
      const same = (a: string, b: string) => {
        const x = norm(a), y = norm(b);
        return !!x && !!y && (x.startsWith(y.slice(0, 5)) || y.startsWith(x.slice(0, 5)));
      };
      for (const b of book.bets) {
        for (const l of b.legs ?? [b]) {
          const r = res.rows.find((r) => r.date === l.date && same(r.home, l.home) && same(r.away, l.away));
          if (!r) continue;
          r.played = { stake: (r.played?.stake ?? 0) + b.stake, odds: b.odds };
          if (r.odds == null) r.odds = b.legs ? l.odds : b.odds;
        }
      }
    } catch {}
  }
  res.rows.sort((a, b) => b.date.localeCompare(a.date) || b.confidence - a.confidence || a.utcDate.localeCompare(b.utcDate));
  res.markets = [...recMap].map(([market, t]) => ({ market, label: MARKET_LABEL[market].short, t })).sort((a, b) => b.t.n - a.t.n);
  res.byMarket = [...marketMap].map(([market, t]) => ({ market, label: MARKET_LABEL[market].short, ...t }));
  res.signals = [...signalMap].map(([market, all]) => ({ market, label: MARKET_LABEL[market].short, all }));
  return res;
}
