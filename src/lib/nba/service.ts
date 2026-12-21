import { addDays, localDay } from "../dates";
import { cmd, getJSON, setJSON, storeEnabled } from "../store";
import { getNbaGames, getNbaPool, nbaEnabled, type NbaGame } from "./espn";
import { getNesineLines, nesineEnabled, type NesineLines } from "./nesine";
import { analyze, buildRatings, settle, NBA_MIN_PICK, type NbaMarket, type NbaRec } from "./model";

// NBA önerileri: futboldan ayrı saklanır (Redis nba:picks:{gün}), karnesi de ayrıdır.
// Maç başlayana kadar öneri güncel listeyi izler, başladıktan sonra sabitlenir.

/** NBA karnesi bu günden itibaren tutulur */
export const NBA_TRACK_START = "2026-12-21";

export interface NbaStoredPick {
  gameId: string;
  home: string;
  away: string;
  utcDate: string;
  market: NbaMarket;
  side: NbaRec["side"];
  line?: number;
  team?: "home" | "away";
  /** Nesine oranı (sadece yöneticiye gösterilir) */
  odds?: number;
  label: string;
  confidence: number;
  ok?: boolean;
  score?: string;
  /** Aynı maçtaki diğer %75+ öneriler */
  signals?: { market: NbaMarket; side: NbaRec["side"]; line?: number; team?: "home" | "away"; odds?: number; label: string; confidence: number; ok?: boolean }[];
}

export interface NbaRow extends NbaStoredPick {
  date: string;
  status: NbaGame["status"];
  clock?: string;
  homeScore: number | null;
  awayScore: number | null;
  homeLogo?: string;
  awayLogo?: string;
  expTotal?: number;
  expMargin?: number;
}

export interface NbaDayResult {
  date: string;
  games: number;
  rows: NbaRow[];
  notes: string[];
}

const key = (d: string) => `nba:picks:${d}`;
const scoreOf = (g: Pick<NbaGame, "homeScore" | "awayScore">) => `${g.homeScore}-${g.awayScore}`;

async function readDay(date: string): Promise<NbaStoredPick[]> {
  if (!storeEnabled()) return [];
  try {
    return (await getJSON<NbaStoredPick[]>(key(date))) ?? [];
  } catch {
    return [];
  }
}

/** Pick ve sinyallerin sonucunu maç skoruna göre işler; değiştiyse true */
function applyResult(p: NbaStoredPick, g: NbaGame): boolean {
  if (g.status !== "FINISHED") return false;
  let ch = false;
  const ok = settle(p, g);
  if (ok != null && (p.ok !== ok || p.score !== scoreOf(g))) { p.ok = ok; p.score = scoreOf(g); ch = true; }
  for (const s of p.signals ?? []) {
    const so = settle(s, g);
    if (so != null && s.ok !== so) { s.ok = so; ch = true; }
  }
  return ch;
}

export async function getNbaDay(date: string, tz: string): Promise<NbaDayResult> {
  const notes: string[] = [];
  if (!nbaEnabled()) return { date, games: 0, rows: [], notes: ["NBA kapalı"] };
  let games: NbaGame[] = [];
  try {
    games = await getNbaGames(date, tz);
  } catch (e) {
    return { date, games: 0, rows: [], notes: [`NBA verisine ulaşılamadı (${e instanceof Error ? e.message : e})`] };
  }
  if (!games.length) return { date, games: 0, rows: [], notes };
  const byId = new Map(games.map((g) => [g.id, g]));
  const stored = await readDay(date);
  const now = Date.now();
  const started = (iso: string) => Date.parse(iso) <= now;

  // Yeni hesap sadece başlamamış (ya da hiç kaydı olmayan) maçlar için gerekir
  const need = games.filter((g) => g.status !== "POSTPONED" && (!started(g.utcDate) || !stored.some((p) => p.gameId === g.id)));
  const fresh = new Map<string, NbaStoredPick & { expTotal: number; expMargin: number }>();
  if (need.length && date >= NBA_TRACK_START) {
    try {
      const pool = await getNbaPool(date);
      let nes = new Map<string, NesineLines>();
      if (nesineEnabled()) {
        try { nes = await getNesineLines(need); } catch (e) { notes.push(`Nesine baremleri alınamadı (${e instanceof Error ? e.message : e})`); }
      }
      const missing = need.filter((g) => !nes.has(g.id) && !started(g.utcDate)).length;
      if (nes.size && missing) notes.push(`${missing} maçın baremi Nesine'de henüz açılmadı`);
      for (const g of need) {
        const rt = buildRatings(pool, Date.parse(g.utcDate));
        const a = analyze(g, rt, nes.get(g.id));
        if (!a || !a.recs.length) continue;
        const [main, ...rest] = a.recs;
        fresh.set(g.id, {
          gameId: g.id, home: g.home, away: g.away, utcDate: g.utcDate,
          market: main.market, side: main.side, line: main.line, team: main.team, odds: main.odds, label: main.label, confidence: main.confidence,
          signals: rest.map((r) => ({ market: r.market, side: r.side, line: r.line, team: r.team, odds: r.odds, label: r.label, confidence: r.confidence })),
          expTotal: a.exp.total, expMargin: a.exp.margin,
        });
      }
    } catch (e) {
      notes.push(`Form verisi alınamadı (${e instanceof Error ? e.message : e})`);
    }
  }

  // Birleştir: başlamış maçın kaydı sabit, başlamamışlar güncel hesabı izler
  const list: NbaStoredPick[] = stored.filter((p) => byId.has(p.gameId) && (started(p.utcDate) || fresh.has(p.gameId)));
  let changed = list.length !== stored.length;
  for (const [id, f] of fresh) {
    const pick: NbaStoredPick = { ...f };
    delete (pick as Partial<typeof f>).expTotal;
    delete (pick as Partial<typeof f>).expMargin;
    const i = list.findIndex((p) => p.gameId === id);
    if (i < 0) { list.push(pick); changed = true; }
    else if (!started(list[i].utcDate) && JSON.stringify(list[i]) !== JSON.stringify(pick)) { list[i] = pick; changed = true; }
  }
  for (const p of list) if (applyResult(p, byId.get(p.gameId)!)) changed = true;
  if (changed && storeEnabled()) {
    try { await setJSON(key(date), list); } catch { /* kayıt yazılamazsa sayfa yine çalışır */ }
  }

  list.sort((a, b) => b.confidence - a.confidence);
  const rows: NbaRow[] = list.slice(0, 10).map((p) => {
    const g = byId.get(p.gameId)!;
    const f = fresh.get(p.gameId);
    return { ...p, date, status: g.status, clock: g.clock, homeScore: g.homeScore, awayScore: g.awayScore, homeLogo: g.homeLogo, awayLogo: g.awayLogo, expTotal: f?.expTotal, expMargin: f?.expMargin };
  });
  return { date, games: games.length, rows, notes };
}

export interface NbaKarneResult {
  rows: NbaRow[];
  tally: { n: number; hit: number };
  byMarket: { market: NbaMarket; label: string; n: number; hit: number }[];
  signals: { n: number; hit: number };
  notes: string[];
}

const MARKET_TR: Record<NbaMarket, string> = { ms: "Maç sonucu", hcp: "Handikap", tot: "Toplam sayı" };

export async function getNbaKarne(tz: string, days = 30): Promise<NbaKarneResult> {
  const notes: string[] = [];
  const today = localDay(new Date(Date.now() - 10 * 3600_000), tz);
  const dates: string[] = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(today, -i);
    if (d >= NBA_TRACK_START) dates.push(d);
  }
  const rows: NbaRow[] = [];
  if (storeEnabled() && dates.length) {
    const raw = await cmd<(string | null)[]>(["MGET", ...dates.map(key)]).catch(() => null);
    for (let i = 0; i < dates.length; i++) {
      const picks: NbaStoredPick[] = raw?.[i] ? JSON.parse(raw[i]!) : [];
      if (!picks.length) continue;
      // Sonucu işlenmemiş ve bitmiş olabilecek maçlar için o günün skorlarını çek
      let games: Map<string, NbaGame> | null = null;
      if (picks.some((p) => p.ok == null && Date.parse(p.utcDate) < Date.now() - 3 * 3600_000)) {
        try {
          games = new Map((await getNbaGames(dates[i], tz, 300)).map((g) => [g.id, g]));
          let ch = false;
          for (const p of picks) { const g = games.get(p.gameId); if (g && applyResult(p, g)) ch = true; }
          if (ch) await setJSON(key(dates[i]), picks).catch(() => undefined);
        } catch (e) {
          notes.push(`${dates[i]} skorları alınamadı (${e instanceof Error ? e.message : e})`);
        }
      }
      picks.sort((a, b) => b.confidence - a.confidence);
      for (const p of picks.slice(0, 10)) {
        const g = games?.get(p.gameId);
        rows.push({ ...p, date: dates[i], status: g?.status ?? (p.ok != null ? "FINISHED" : "SCHEDULED"), clock: g?.clock, homeScore: g?.homeScore ?? null, awayScore: g?.awayScore ?? null });
      }
    }
  }
  const done = rows.filter((r) => r.ok != null);
  const byMarket = (["ms", "hcp", "tot"] as NbaMarket[]).map((m) => {
    const x = done.filter((r) => r.market === m);
    return { market: m, label: MARKET_TR[m], n: x.length, hit: x.filter((r) => r.ok).length };
  });
  const sig = done.flatMap((r) => (r.signals ?? []).filter((s) => s.ok != null));
  rows.sort((a, b) => b.date.localeCompare(a.date) || b.confidence - a.confidence);
  return { rows, tally: { n: done.length, hit: done.filter((r) => r.ok).length }, byMarket, signals: { n: sig.length, hit: sig.filter((s) => s.ok).length }, notes };
}

export { NBA_MIN_PICK };

/** Üyelere Nesine oranları gösterilmez */
export function stripOdds<T extends { odds?: number; signals?: { odds?: number }[] }>(r: T): T {
  return { ...r, odds: undefined, signals: r.signals?.map((s) => ({ ...s, odds: undefined })) };
}
