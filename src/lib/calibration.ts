import type { Market } from "./model";
import { getJSON, readPicks, setJSON, storeEnabled } from "./store";
import { addDays, localDay } from "./dates";
import { TRACK_START } from "./trackStart";

// Karnedeki gerçek sonuçlarla model güvenini düzeltir (kalibrasyon).
// Gruplar: tip (1.5 Üst, İY 0.5 Üst…) × güven aralığı. Az sonuçta düzeltme küçük kalır,
// sonuç biriktikçe güven o gruptaki gerçek isabete yaklaşır. Aşağı yönde sınır yok
// (kötü giden tip kendiliğinden %75'in altına düşüp listeden çıkar), yukarı en fazla +5 puan.

interface Group { n: number; hit: number; raw: number }
export interface Calibration { at: number; n: number; groups: Record<string, Group> }

const KEY = "calib:v1";
const TTL = 30 * 60_000;
const band = (raw: number) => (raw >= 95 ? "95" : raw >= 85 ? "85" : raw >= 75 ? "75" : "60");
const empty = (): Calibration => ({ at: Date.now(), n: 0, groups: {} });

export async function loadCalibration(): Promise<Calibration> {
  if (!storeEnabled()) return empty();
  const c = await getJSON<Calibration>(KEY).catch(() => null);
  if (c && Date.now() - c.at < TTL) return c;
  const fresh = empty();
  const today = localDay(new Date(), "Europe/Istanbul");
  const add = (market: Market, raw: number, ok: boolean) => {
    for (const k of [market, `${market}:${band(raw)}`]) {
      const g = (fresh.groups[k] ??= { n: 0, hit: 0, raw: 0 });
      g.n++;
      g.hit += ok ? 1 : 0;
      g.raw += raw;
    }
    fresh.n++;
  };
  for (let d = TRACK_START, i = 0; d <= today && i < 120; d = addDays(d, 1), i++) {
    const picks = await readPicks(d).catch(() => []);
    for (const p of picks) {
      if (p.ok != null) add(p.market, p.raw ?? p.confidence, p.ok);
      for (const s of p.signals ?? []) if (s.ok != null) add(s.market, s.raw ?? s.confidence, s.ok);
    }
  }
  await setJSON(KEY, fresh).catch(() => undefined);
  return fresh;
}

const shift = (g: Group | undefined, k: number) => (g && g.n ? ((g.hit / g.n) * 100 - g.raw / g.n) * (g.n / (g.n + k)) : 0);

/** Ham güveni karnedeki gerçek isabete göre düzeltir */
export function calibrate(c: Calibration | null | undefined, market: Market, raw: number): number {
  if (!c?.n) return raw;
  const b = c.groups[`${market}:${band(raw)}`];
  const adj = b && b.n >= 10 ? shift(b, 20) : shift(c.groups[market], 40);
  return Math.max(1, Math.min(99, Math.round(raw + Math.min(5, adj))));
}
