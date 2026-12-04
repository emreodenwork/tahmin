/** Önerilen listeye girmek için en az güven (sunucu ve istemci ortak) */
export const MIN_PICK = 75;

export type StakeTier = "Normal" | "Güçlü" | "Çok güçlü";

/**
 * EMRE'nin basış kuralı (güncel kasaya göre):
 *  güven %75-89 → %10 (Normal), %90+ → %15 (Güçlü),
 *  %90+ ve model ihtimali büronun ima ettiğinin (1/oran) en az 10 puan üstünde → %25 (Çok güçlü).
 *  Oran yoksa %25 kademesi uygulanmaz.
 */
export function stakePlan(confidence: number, odds: number | undefined, bank: number): { tier: StakeTier; pct: number; amount: number } | null {
  if (confidence < MIN_PICK || !(bank > 0)) return null;
  let tier: StakeTier = "Normal";
  let pct = 10;
  if (confidence >= 90) {
    tier = "Güçlü";
    pct = 15;
    if (odds && odds > 1 && confidence - 100 / odds >= 10) {
      tier = "Çok güçlü";
      pct = 25;
    }
  }
  return { tier, pct, amount: Math.max(10, Math.round((bank * pct) / 100 / 10) * 10) };
}
