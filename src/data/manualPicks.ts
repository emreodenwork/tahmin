import type { Market } from "@/lib/model";

/**
 * Uygulamanın verdiği ama veri kaynağı sonradan düştüğü için karnede yeniden hesaplanamayan öneriler.
 * Sonuç elle girilir. (API-Football 3 Aralık gecesi askıya alındı; kupa maçları oradan geliyordu.)
 */
export interface ManualPick {
  date: string;
  home: string;
  away: string;
  market: Market;
  label: string;
  confidence: number;
  ok: boolean;
  score: string;
}

export const MANUAL_PICKS: ManualPick[] = [
  { date: "2026-12-03", home: "Juventus", away: "Sassuolo", market: "over25", label: "2.5 Üst", confidence: 64, ok: true, score: "2-1" },
];
