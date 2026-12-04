import type { Match } from "../types";
import { getJSON, setJSON, storeEnabled } from "../store";

// The Odds API (the-odds-api.com): ücretsiz paket ayda 500 kredi. Bir lig için h2h + totals
// (EU bölgesi) çekmek 2 kredi. Kredi harcamamak için:
//  - önce ücretsiz /events ile o gün maçı olan ligler bulunur,
//  - sadece onların oranları günde en fazla 2 kez çekilir ve Redis'te saklanır.
// ODDS_API_KEY yoksa hiç çalışmaz.

const BASE = "https://api.the-odds-api.com/v4/sports";
const SPORTS = [
  "soccer_epl",
  "soccer_efl_champ",
  "soccer_spain_la_liga",
  "soccer_italy_serie_a",
  "soccer_germany_bundesliga",
  "soccer_france_ligue_one",
  "soccer_turkey_super_league",
  "soccer_netherlands_eredivisie",
  "soccer_portugal_primeira_liga",
  "soccer_uefa_champs_league",
  "soccer_uefa_europa_league",
  "soccer_uefa_europa_conference_league",
  "soccer_fa_cup",
  "soccer_england_efl_cup",
  "soccer_spain_copa_del_rey",
  "soccer_germany_dfb_pokal",
  "soccer_italy_coppa_italia",
  "soccer_france_coupe_de_france",
  "soccer_germany_bundesliga2",
];
const REFRESH_MS = 24 * 3600_000; // günde bir çekim, lig başı 1 kredi: ayda ~300 kredi

export interface OddsEvent {
  commence: string;
  home: string;
  away: string;
  books: number;
  h2h?: { home?: number; away?: number; draw?: number };
  totals: Record<string, { over?: number; under?: number }>;
}

interface Cached {
  at: number;
  events: OddsEvent[];
  remaining?: string;
  errors?: string[];
}

export const oddsApiEnabled = () => !!process.env.ODDS_API_KEY && storeEnabled();

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : undefined);

interface RawEvent {
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers?: { markets: { key: string; outcomes: { name: string; price: number; point?: number }[] }[] }[];
}

function slim(e: RawEvent): OddsEvent {
  const h: number[] = [], a: number[] = [], d: number[] = [];
  const tot: Record<string, { over: number[]; under: number[] }> = {};
  for (const b of e.bookmakers ?? [])
    for (const m of b.markets) {
      if (m.key === "h2h")
        for (const o of m.outcomes) (o.name === e.home_team ? h : o.name === e.away_team ? a : d).push(o.price);
      if (m.key === "totals")
        for (const o of m.outcomes) {
          const k = String(o.point);
          tot[k] ??= { over: [], under: [] };
          (o.name === "Over" ? tot[k].over : tot[k].under).push(o.price);
        }
    }
  const totals: OddsEvent["totals"] = {};
  for (const [k, v] of Object.entries(tot)) totals[k] = { over: avg(v.over), under: avg(v.under) };
  return {
    commence: e.commence_time,
    home: e.home_team,
    away: e.away_team,
    books: e.bookmakers?.length ?? 0,
    h2h: { home: avg(h), away: avg(a), draw: avg(d) },
    totals,
  };
}

/** Günün (UTC aralığı) oranları; Redis'ten ya da gerekiyorsa API'den */
export async function oddsForDay(date: string): Promise<OddsEvent[]> {
  if (!oddsApiEnabled()) return [];
  const key = `odds:v5:${date}`;
  const cached = await getJSON<Cached>(key).catch(() => null);
  if (cached && Date.now() - cached.at < REFRESH_MS) return cached.events;
  // Aynı anda birden çok sayfa isteği servisi yormasın (429): biri çekerken diğerleri beklemez
  const lock = await getJSON<number>("odds:lock").catch(() => null);
  if (lock && Date.now() - lock < 90_000) return cached?.events ?? [];
  await setJSON("odds:lock", Date.now()).catch(() => undefined);
  const apiKey = process.env.ODDS_API_KEY!;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const get = async (url: string) => {
    for (let i = 0; i < 3; i++) {
      const r = await fetch(url, { cache: "no-store" }).catch(() => null);
      if (r?.status !== 429) return r;
      await wait(1200 * (i + 1));
    }
    return null;
  };
  const from = `${date}T00:00:00Z`;
  const to = `${date}T23:59:59Z`;
  const range = `commenceTimeFrom=${from}&commenceTimeTo=${to}`;
  // 1) Ücretsiz: hangi liglerde o gün maç var
  const active: string[] = [];
  // Sırayla: aynı anda çok istek atınca servis 429 dönüyor
  let failed = 0;
  const errors: string[] = [];
  for (const s of SPORTS) {
    const r = await get(`${BASE}/${s}/events?apiKey=${apiKey}&${range}`);
    await wait(250);
    if (!r || (!r.ok && r.status !== 404 && r.status !== 422)) failed++;
    if (!r?.ok) errors.push(`${s}:${r?.status ?? "ağ"}`);
    if (r?.ok && ((await r.json()) as unknown[]).length) active.push(s);
  }
  // 2) Sadece o liglerin oranları (lig başı 2 kredi)
  const events: OddsEvent[] = [];
  let remaining: string | undefined;
  for (const s of active) {
    const r = await get(`${BASE}/${s}/odds?apiKey=${apiKey}&regions=eu&markets=totals&oddsFormat=decimal&${range}`);
    await wait(250);
    remaining = r?.headers.get("x-requests-remaining") ?? remaining;
    if (!r?.ok) {
      failed++;
      errors.push(`${s} odds:${r?.status ?? "ağ"}`);
      if (r?.status === 401) break;
      continue;
    }
    events.push(...((await r.json()) as RawEvent[]).map(slim));
  }
  // Hata olduysa ya da hiç oran gelmediyse kısa süre sonra yeniden denensin
  const at = failed || !events.length ? Date.now() - REFRESH_MS + 20 * 60_000 : Date.now();
  if (cached?.events.length && !events.length) return cached.events;
  await setJSON(key, { at, events, remaining, errors } satisfies Cached).catch(() => undefined);
  if (remaining) await setJSON("odds:remaining", remaining).catch(() => undefined);
  return events;
}

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !/^(united|city|real|club|sporting|athletic|atletico|inter|calcio|hotspur|albion)$/.test(w));

const fact = (k: number): number => (k <= 1 ? 1 : k * fact(k - 1));
/** Poisson: toplam gol > line olasılığı */
const pOver = (lambda: number, line: number) => {
  let cdf = 0;
  for (let k = 0; k <= Math.floor(line); k++) cdf += (Math.exp(-lambda) * lambda ** k) / fact(k);
  return 1 - cdf;
};

/**
 * Bürolarda 1.5 Üst / İY 0.5 Üst çizgisi çoğu zaman yok. Var olan alt/üst çizgisinden (tercihen 2.5)
 * beklenen gol sayısı bulunur, istenen çizginin oranı aynı büro marjıyla tahmin edilir.
 */
export function estimateOver(e: OddsEvent, line: number, firstHalf = false): number | undefined {
  const keys = Object.keys(e.totals).sort((a, b) => Math.abs(Number(a) - 2.5) - Math.abs(Number(b) - 2.5));
  const k = keys.find((x) => e.totals[x].over && e.totals[x].under);
  if (!k) return undefined;
  const { over, under } = e.totals[k] as { over: number; under: number };
  const margin = 1 / over + 1 / under;
  const target = 1 / over / margin;
  let lo = 0.1, hi = 8;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (pOver(mid, Number(k)) < target) lo = mid;
    else hi = mid;
  }
  const lambda = firstHalf ? lo * 0.45 : lo;
  const p = pOver(lambda, line);
  const odd = 1 / (p * margin);
  return odd > 1.01 ? Math.round(odd * 100) / 100 : 1.01;
}

/** Maçın oran kaydını başlama saati ve takım adlarıyla bulur */
export function findOdds(m: Match, events: OddsEvent[]): OddsEvent | undefined {
  const t = Date.parse(m.utcDate);
  const hw = norm(m.home), aw = norm(m.away);
  return events.find((e) => {
    if (Math.abs(Date.parse(e.commence) - t) > 15 * 60_000) return false;
    const eh = norm(e.home), ea = norm(e.away);
    return hw.some((w) => eh.includes(w)) || aw.some((w) => ea.includes(w));
  });
}
