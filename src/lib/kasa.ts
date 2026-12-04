import { getJSON, setJSON, storeEnabled } from "./store";
import { getMatchDetail } from "./matches";
import { settledOutcome } from "./ruleOutcome";

// Kasa defteri sunucuda saklanır, her cihazda aynı görünür. Sonuçlar maç verisinden otomatik işlenir.

export interface Bet {
  id: string;
  matchId?: string;
  date: string;
  utcDate?: string;
  home: string;
  away: string;
  market: string;
  label: string;
  odds: number;
  stake: number;
  ok?: boolean;
  score?: string;
  /** Kombine kupon: hepsi tutarsa tutar, biri yatarsa yatar */
  legs?: Leg[];
}

/** Kombine kupondaki tek maç */
export interface Leg {
  matchId: string;
  date: string;
  utcDate?: string;
  home: string;
  away: string;
  market: string;
  label: string;
  odds?: number;
  ok?: boolean;
  score?: string;
}

export interface Book {
  start: number;
  bets: Bet[];
}

const KEY = "kasa:v1";

// İlk kayıt: 3 Aralık, Tottenham - Fulham 1.5 Üst, bütün kasa @1.31, tuttu (1-1)
const SEED: Book = {
  start: 8031,
  bets: [
    {
      id: "seed-tottenham",
      date: "2026-12-03",
      utcDate: "2026-12-03T20:00:00Z",
      home: "Tottenham",
      away: "Fulham",
      market: "over15",
      label: "1.5 Üst",
      odds: 1.31,
      stake: 8031,
      ok: true,
      score: "1-1",
    },
  ],
};

export async function loadBook(): Promise<Book> {
  if (!storeEnabled()) return SEED;
  const b = await getJSON<Book>(KEY);
  if (b) return b;
  await setJSON(KEY, SEED);
  return SEED;
}

export const saveBook = (b: Book) => setJSON(KEY, b);

/** Başlamış ve sonucu bekleyen oyunların sonucunu kaynağından okur */
export async function settle(b: Book): Promise<boolean> {
  let dirty = false;
  const read = async (x: { ok?: boolean; matchId?: string; utcDate?: string; market: string; score?: string }) => {
    if (x.ok != null || !x.matchId || !x.utcDate || Date.parse(x.utcDate) > Date.now()) return;
    const d = await getMatchDetail(x.matchId).catch(() => null);
    if (!d) return;
    const ok = settledOutcome(x.market, d.match);
    if (ok == null) return;
    x.ok = ok;
    x.score = `${d.match.homeScore}-${d.match.awayScore}`;
    dirty = true;
  };
  await Promise.all(
    b.bets.map(async (x) => {
      if (x.ok != null) return;
      if (!x.legs) return read(x);
      await Promise.all(x.legs.map(read));
      if (x.legs.some((l) => l.ok === false)) x.ok = false;
      else if (x.legs.every((l) => l.ok === true)) x.ok = true;
      if (x.ok != null) dirty = true;
    }),
  );
  return dirty;
}

export const profit = (x: Bet) => (x.ok === true ? x.stake * (x.odds - 1) : x.ok === false ? -x.stake : 0);
