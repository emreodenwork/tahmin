// NBA modeli: son 60 günün sonuçlarından rakibe göre düzeltilmiş hücum/savunma puanı, iç saha avantajı ve
// arka arkaya maç yorgunluğu; varsa piyasa çizgisiyle karıştırılır. Marj ve toplam sayı normal dağılım sayılır.
import type { NbaGame } from "./espn";
import type { NesineLines } from "./nesine";

export const NBA_MIN_PICK = Number(process.env.NBA_MIN_PICK ?? 65);
const HCA = 1.2; // takım başına iç saha avantajı (sayı)
const B2B = 1.6; // dün de oynayan takımın sayı kaybı
const SD_MARGIN = Math.sqrt(12.3 ** 2 + 3.5 ** 2);
const SD_TOTAL = Math.sqrt(18 ** 2 + 4 ** 2);
const SD_TEAM = Math.sqrt(11 ** 2 + 3 ** 2);
/** Tek maçın modelden sapması bu kadar sayıyla sınırlanır (savunması güçlü rakibe karşı kötü gece gibi aykırı skorlar ortalamayı bozmasın) */
const CLIP = 12;
/** Nesine'de bu oranın altındaki seçenekler anlamsız sayılır */
const MIN_ODDS = 1.1;

export type NbaMarket = "ms" | "hcp" | "tot";
export interface NbaRec {
  market: NbaMarket;
  side: "home" | "away" | "over" | "under";
  /** hcp: seçilen takıma eklenen çizgi (−4.5 / +6.5); tot: toplam sayı çizgisi */
  line?: number;
  /** Takım sayısı pazarı: hangi takımın sayısı (yoksa maç toplamı) */
  team?: "home" | "away";
  /** Nesine oranı */
  odds?: number;
  label: string;
  confidence: number;
}
export interface NbaAnalysis {
  exp: { home: number; away: number; margin: number; total: number };
  recs: NbaRec[];
}

const erf = (x: number) => {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return x >= 0 ? y : -y;
};
const cdf = (z: number) => 0.5 * (1 + erf(z / Math.SQRT2));
/** Ham olasılığı biraz sönümle (aşırı iddialı olmasın) ve %'ye çevir */
const conf = (p: number) => Math.min(95, Math.round(100 * (0.5 + (p - 0.5) * 0.9)));

export interface Ratings {
  L: number;
  off: Map<string, number>;
  def: Map<string, number>;
  games: Map<string, number>;
  last: Map<string, number>;
}

export function buildRatings(pool: NbaGame[], asOf: number): Ratings {
  const w = (g: NbaGame) => 0.5 ** ((asOf - Date.parse(g.utcDate)) / 86_400_000 / 25);
  const obs: { i: string; j: string; y: number; s: 1 | -1; w: number }[] = [];
  const games = new Map<string, number>(), last = new Map<string, number>();
  for (const g of pool) {
    if (Date.parse(g.utcDate) >= asOf) continue;
    const ww = w(g), t = Date.parse(g.utcDate);
    obs.push({ i: g.homeId, j: g.awayId, y: g.homeScore!, s: 1, w: ww }, { i: g.awayId, j: g.homeId, y: g.awayScore!, s: -1, w: ww });
    for (const id of [g.homeId, g.awayId]) {
      games.set(id, (games.get(id) ?? 0) + 1);
      last.set(id, Math.max(last.get(id) ?? 0, t));
    }
  }
  const sw = obs.reduce((a, o) => a + o.w, 0) || 1;
  const L = obs.reduce((a, o) => a + o.w * o.y, 0) / sw || 114;
  const off = new Map<string, number>(), def = new Map<string, number>();
  const K = 4;
  for (let it = 0; it < 12; it++) {
    const no = new Map<string, [number, number]>(), nd = new Map<string, [number, number]>();
    for (const o of obs) {
      const oi = off.get(o.i) ?? 0, dj = def.get(o.j) ?? 0;
      // Rakibin savunması ve iç saha düşüldükten sonra kalan sapma; aykırı geceler kırpılır
      const r = Math.max(-CLIP, Math.min(CLIP, o.y - L - o.s * HCA - oi - dj));
      const a = no.get(o.i) ?? [0, 0];
      no.set(o.i, [a[0] + o.w * (oi + r), a[1] + o.w]);
      const b = nd.get(o.j) ?? [0, 0];
      nd.set(o.j, [b[0] + o.w * (dj + r), b[1] + o.w]);
    }
    for (const [id, [s, ww]] of no) off.set(id, s / (ww + K));
    for (const [id, [s, ww]] of nd) def.set(id, s / (ww + K));
  }
  return { L, off, def, games, last };
}

/** Maç için beklenen sayılar; yeterli veri yoksa null */
export function expected(g: NbaGame, r: Ratings) {
  const t = Date.parse(g.utcDate);
  if ((r.games.get(g.homeId) ?? 0) < 10 || (r.games.get(g.awayId) ?? 0) < 10) return null;
  const tired = (id: string) => (t - (r.last.get(id) ?? 0) < 30 * 3600_000 ? B2B : 0);
  let home = r.L + (r.off.get(g.homeId) ?? 0) + (r.def.get(g.awayId) ?? 0) + HCA - tired(g.homeId);
  let away = r.L + (r.off.get(g.awayId) ?? 0) + (r.def.get(g.homeId) ?? 0) - HCA - tired(g.awayId);
  let margin = home - away, total = home + away;
  if (g.mktSpread != null) margin = 0.55 * margin + 0.45 * -g.mktSpread;
  if (g.mktTotal != null) total = 0.55 * total + 0.45 * g.mktTotal;
  home = (total + margin) / 2;
  away = (total - margin) / 2;
  return { home, away, margin, total };
}

interface Cand extends NbaRec { odds: number }

/** Sadece Nesine'de açık olan barem çizgilerinden öneri üretir: her pazarda %75'i geçen en yüksek oranlı seçenek */
export function analyze(g: NbaGame, r: Ratings, nes: NesineLines | undefined): NbaAnalysis | null {
  const exp = expected(g, r);
  if (!exp || !nes) return null;
  const cands: Cand[] = [];
  const add = (c: Cand) => {
    if (c.confidence >= NBA_MIN_PICK && c.odds >= MIN_ODDS) cands.push(c);
  };
  const pHome = cdf(exp.margin / SD_MARGIN);
  if (nes.ms) {
    add({ market: "ms", side: "home", label: `${g.home} kazanır`, confidence: conf(pHome), odds: nes.ms[0] });
    add({ market: "ms", side: "away", label: `${g.away} kazanır`, confidence: conf(1 - pHome), odds: nes.ms[1] });
  }
  const sgn = (n: number) => `${n > 0 ? "+" : "−"}${Math.abs(n)}`;
  for (const h of nes.hcp) {
    // Ev sahibi marj + çizgi > 0 ise ev tutar
    const pc = 1 - cdf((-h.line - exp.margin) / SD_MARGIN);
    add({ market: "hcp", side: "home", line: h.line, label: `${g.home} ${sgn(h.line)} handikap`, confidence: conf(pc), odds: h.home });
    add({ market: "hcp", side: "away", line: -h.line, label: `${g.away} ${sgn(-h.line)} handikap`, confidence: conf(1 - pc), odds: h.away });
  }
  const tots = (list: NesineLines["tot"], mean: number, sd: number, team?: "home" | "away") => {
    const nm = team ? `${team === "home" ? g.home : g.away} sayısı ` : "Toplam ";
    for (const t of list) {
      const po = 1 - cdf((t.line - mean) / sd);
      add({ market: "tot", team, side: "over", line: t.line, label: `${nm}Üst ${t.line}`, confidence: conf(po), odds: t.over });
      add({ market: "tot", team, side: "under", line: t.line, label: `${nm}Alt ${t.line}`, confidence: conf(1 - po), odds: t.under });
    }
  };
  tots(nes.tot, exp.total, SD_TOTAL);
  tots(nes.homeTot, exp.home, SD_TEAM, "home");
  tots(nes.awayTot, exp.away, SD_TEAM, "away");
  // Her pazar grubunda (maç sonucu, handikap, toplam, ev takımı, deplasman takımı) %75'i geçen en yüksek oranlı seçenek
  const group = (c: Cand) => (c.market === "tot" ? `tot:${c.team ?? ""}` : c.market);
  const best = new Map<string, Cand>();
  for (const c of cands) {
    const b = best.get(group(c));
    if (!b || c.odds > b.odds) best.set(group(c), c);
  }
  const recs = [...best.values()].sort((a, b) => b.confidence - a.confidence || b.odds - a.odds);
  return { exp, recs };
}

/** Biten maçta öneri tuttu mu (yarım çizgiler olduğu için beraberlik yok); bitmediyse null */
export function settle(rec: Pick<NbaRec, "market" | "side" | "line" | "team">, g: Pick<NbaGame, "status" | "homeScore" | "awayScore">): boolean | null {
  if (g.status !== "FINISHED" || g.homeScore == null || g.awayScore == null) return null;
  const margin = g.homeScore - g.awayScore;
  if (rec.market === "ms") return rec.side === "home" ? margin > 0 : margin < 0;
  if (rec.market === "hcp") return (rec.side === "home" ? margin : -margin) + rec.line! > 0;
  const total = rec.team === "home" ? g.homeScore : rec.team === "away" ? g.awayScore : g.homeScore + g.awayScore;
  return rec.side === "over" ? total > rec.line! : total < rec.line!;
}
