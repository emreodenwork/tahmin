// NBA modeli: son 60 günün sonuçlarından rakibe göre düzeltilmiş hücum/savunma puanı, iç saha avantajı ve
// arka arkaya maç yorgunluğu; varsa piyasa çizgisiyle karıştırılır. Marj ve toplam sayı normal dağılım sayılır.
import type { NbaGame } from "./espn";

export const NBA_MIN_PICK = 75;
const HCA = 1.2; // takım başına iç saha avantajı (sayı)
const B2B = 1.6; // dün de oynayan takımın sayı kaybı
const SD_MARGIN = Math.sqrt(12.3 ** 2 + 3.5 ** 2);
const SD_TOTAL = Math.sqrt(18 ** 2 + 4 ** 2);

export type NbaMarket = "ms" | "hcp" | "tot";
export interface NbaRec {
  market: NbaMarket;
  side: "home" | "away" | "over" | "under";
  /** hcp: seçilen takıma eklenen çizgi (−4.5 / +6.5); tot: toplam sayı çizgisi */
  line?: number;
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
      const e = o.y - L - o.s * HCA;
      const a = no.get(o.i) ?? [0, 0];
      no.set(o.i, [a[0] + o.w * (e - (def.get(o.j) ?? 0)), a[1] + o.w]);
      const b = nd.get(o.j) ?? [0, 0];
      nd.set(o.j, [b[0] + o.w * (e - (off.get(o.i) ?? 0)), b[1] + o.w]);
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

export function analyze(g: NbaGame, r: Ratings): NbaAnalysis | null {
  const exp = expected(g, r);
  if (!exp) return null;
  const recs: NbaRec[] = [];
  const winHome = cdf(exp.margin / SD_MARGIN);
  for (const side of ["home", "away"] as const) {
    const p = side === "home" ? winHome : 1 - winHome;
    const name = side === "home" ? g.home : g.away;
    if (conf(p) >= NBA_MIN_PICK) recs.push({ market: "ms", side, label: `${name} kazanır`, confidence: conf(p) });
    // Handikap: %75'i geçen EN SIKI çizgi (ör. "Lakers −4.5" ya da "Nets +9.5")
    const m = side === "home" ? exp.margin : -exp.margin;
    if (m < 0) continue; // handikap sadece modelin güçlü bulduğu takım için (iki tarafa birden çizgi verilmez)
    for (let L = -15.5; L <= 15.5; L += 1) {
      const pc = 1 - cdf((-L - m) / SD_MARGIN);
      if (conf(pc) >= NBA_MIN_PICK) {
        recs.push({ market: "hcp", side, line: L, label: `${name} ${L > 0 ? "+" : "−"}${Math.abs(L)} handikap`, confidence: conf(pc) });
        break;
      }
    }
  }
  // Toplam sayı: %75'i geçen en sıkı alt/üst çizgisi
  for (let T = 260.5; T >= 180.5; T -= 1) {
    const p = 1 - cdf((T - exp.total) / SD_TOTAL);
    if (conf(p) >= NBA_MIN_PICK) {
      recs.push({ market: "tot", side: "over", line: T, label: `Üst ${T} sayı`, confidence: conf(p) });
      break;
    }
  }
  for (let T = 180.5; T <= 260.5; T += 1) {
    const p = cdf((T - exp.total) / SD_TOTAL);
    if (conf(p) >= NBA_MIN_PICK) {
      recs.push({ market: "tot", side: "under", line: T, label: `Alt ${T} sayı`, confidence: conf(p) });
      break;
    }
  }
  // Alt ve üst birlikte çıkarsa sadece çizgisi beklentiye yakın olanı tut
  const tots = recs.filter((r) => r.market === "tot");
  if (tots.length === 2) {
    const drop = Math.abs(tots[0].line! - exp.total) < Math.abs(tots[1].line! - exp.total) ? tots[1] : tots[0];
    recs.splice(recs.indexOf(drop), 1);
  }
  recs.sort((a, b) => b.confidence - a.confidence);
  return { exp, recs };
}

/** Biten maçta öneri tuttu mu (yarım çizgiler olduğu için beraberlik yok); bitmediyse null */
export function settle(rec: Pick<NbaRec, "market" | "side" | "line">, g: Pick<NbaGame, "status" | "homeScore" | "awayScore">): boolean | null {
  if (g.status !== "FINISHED" || g.homeScore == null || g.awayScore == null) return null;
  const margin = g.homeScore - g.awayScore;
  if (rec.market === "ms") return rec.side === "home" ? margin > 0 : margin < 0;
  if (rec.market === "hcp") return (rec.side === "home" ? margin : -margin) + rec.line! > 0;
  const total = g.homeScore + g.awayScore;
  return rec.side === "over" ? total > rec.line! : total < rec.line!;
}
