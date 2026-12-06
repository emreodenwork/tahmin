import { MIN_PICK } from "./matchesClient";

// Canlı tahmin modeli: maçın şu anki durumundan (dakika, skor, kırmızı kartlar, şutlar)
// kalan sürede atılacak golleri iki bağımsız Poisson süreciyle tahmin eder.

export interface LiveTeamStats {
  shots?: number;
  onTarget?: number;
  corners?: number;
  possession?: number;
}

export interface LiveState {
  /** Oynanan dakika (uzatmalar dahil, ör. 47 = 45+2 değil ikinci yarı 47) */
  minute: number;
  /** 1 = ilk yarı, 2 = ikinci yarı; devre arası için halftime=true */
  period: number;
  halftime?: boolean;
  homeGoals: number;
  awayGoals: number;
  homeReds: number;
  awayReds: number;
  home: LiveTeamStats;
  away: LiveTeamStats;
  /** Ligin maç başı gol ortalaması (yoksa 2.7) */
  leagueGoals?: number;
}

export interface LivePick {
  id: string;
  label: string;
  confidence: number;
}

export interface LiveAnalysis {
  remaining: number;
  /** Kalan sürede beklenen gol (ev, deplasman) */
  xHome: number;
  xAway: number;
  /** %75 ve üstü, henüz kesinleşmemiş tahminler (güvene göre) */
  picks: LivePick[];
  reasons: string[];
}

// Bir takımın 90 dakikada beklenen şut ve isabetli şut sayısı (Avrupa ligleri ortalaması)
const SHOTS_90 = 12.5;
const SOT_90 = 4.3;

/** Kalan normal süre + tahmini uzatma */
export function remainingMinutes(s: Pick<LiveState, "minute" | "period" | "halftime">): number {
  if (s.halftime) return 45 + 5;
  if (s.period <= 1) return Math.max(0, 45 - s.minute) + 2 + 45 + 5;
  return s.minute >= 90 ? Math.max(1, 95 - s.minute) : 90 - s.minute + 5;
}

/** Maç ilerledikçe gol yoğunluğu artar (0. dk ×0.8 → 90. dk ×1.2, ortalaması 1) */
const timeFactor = (t: number) => 0.8 + (0.4 * Math.min(t, 95)) / 90;

function poisson(k: number, l: number): number {
  let p = Math.exp(-l);
  for (let i = 1; i <= k; i++) p *= l / i;
  return p;
}

/** P(X >= k) */
const atLeast = (k: number, l: number) => {
  if (k <= 0) return 1;
  let s = 0;
  for (let i = 0; i < k; i++) s += poisson(i, l);
  return Math.max(0, 1 - s);
};

/** Model hatası payı: olasılığı biraz 50'ye çeker (aşırı güveni önler) */
const temper = (p: number) => 0.5 + (p - 0.5) * 0.94;

export function analyzeLive(s: LiveState): LiveAnalysis {
  const reasons: string[] = [];
  const lg = s.leagueGoals ?? 2.7;
  // Ev sahibi avantajı: gollerin ~%56'sı
  let rateH = (lg * 0.56) / 90;
  let rateA = (lg * 0.44) / 90;

  // Sayı üstünlüğü: eksik takımın golü ~%33 azalır, rakibinki ~%25 artar (her eksik oyuncu için)
  const diff = s.awayReds - s.homeReds;
  if (diff !== 0) {
    const fav = diff > 0 ? "Ev sahibi" : "Deplasman";
    const n = Math.abs(diff);
    if (diff > 0) {
      rateH *= 1.25 ** n;
      rateA *= 0.67 ** n;
    } else {
      rateA *= 1.25 ** n;
      rateH *= 0.67 ** n;
    }
    reasons.push(`${fav} ${n} kişi fazla oynuyor`);
  }

  // Oyun temposu: şimdiye kadarki şutlar beklenene göre fazla mı az mı (dakika ilerledikçe daha çok güvenilir)
  const t = s.halftime ? 45 : Math.max(1, s.minute);
  const weight = Math.min(1, t / 90) * 0.6;
  const tempo = (st: LiveTeamStats) => {
    if (st.shots == null && st.onTarget == null) return 1;
    const exp = ((st.onTarget != null ? SOT_90 : SHOTS_90) * t) / 90;
    const got = st.onTarget ?? st.shots ?? 0;
    const ratio = (got + 1) / (exp + 1);
    return Math.min(1.45, Math.max(0.7, 1 + (ratio - 1) * weight));
  };
  const th = tempo(s.home);
  const ta = tempo(s.away);
  rateH *= th;
  rateA *= ta;
  const shotTxt = (st: LiveTeamStats) => (st.onTarget != null ? `${st.shots ?? "?"} şut (${st.onTarget} isabetli)` : st.shots != null ? `${st.shots} şut` : "");
  if (s.home.shots != null || s.home.onTarget != null) reasons.push(`Şutlar: ${shotTxt(s.home)} – ${shotTxt(s.away)}`);
  if ((th + ta) / 2 > 1.12) reasons.push("Tempo yüksek, beklenenden çok pozisyon var");
  if ((th + ta) / 2 < 0.9) reasons.push("Tempo düşük, pozisyon az");

  // Skor durumu: geç dakikalarda geride olan bastırır, öndeki geri çekilir
  const late = !s.halftime && s.period >= 2 && s.minute >= 55;
  if (late && s.homeGoals !== s.awayGoals) {
    const homeBehind = s.homeGoals < s.awayGoals;
    rateH *= homeBehind ? 1.15 : 0.92;
    rateA *= homeBehind ? 0.92 : 1.15;
  }

  const remaining = remainingMinutes(s);
  const start = s.halftime ? 45 : s.period <= 1 ? s.minute : Math.max(45, s.minute);
  let tf = 0;
  for (let i = 0; i < remaining; i++) tf += timeFactor(start + i + 0.5);
  const xHome = rateH * tf;
  const xAway = rateA * tf;
  const x = xHome + xAway;

  const goals = s.homeGoals + s.awayGoals;
  const cands: LivePick[] = [];
  const add = (id: string, label: string, p: number) => {
    const c = Math.round(temper(p) * 100);
    // %97 üstü neredeyse kesinleşmiş demektir; oranı olmaz, göstermeye değmez
    if (c >= MIN_PICK && c <= 97) cands.push({ id, label, confidence: c });
  };

  // Alt/Üst: sadece henüz tutmamış çizgiler
  for (const line of [0.5, 1.5, 2.5, 3.5, 4.5]) {
    if (goals > line) continue;
    add(`o${line}`, `${line} Üst`, atLeast(Math.ceil(line - goals), x));
  }
  // KG Var: golü olmayan taraf(lar) gol atmalı
  if (s.homeGoals === 0 || s.awayGoals === 0) {
    const ph = s.homeGoals > 0 ? 1 : atLeast(1, xHome);
    const pa = s.awayGoals > 0 ? 1 : atLeast(1, xAway);
    add("btts", "KG Var", ph * pa);
  }

  // Maç sonucu ve çifte şans (kalan gollerin dağılımı)
  let p1 = 0, px = 0, p2 = 0;
  for (let i = 0; i <= 10; i++)
    for (let j = 0; j <= 10; j++) {
      const p = poisson(i, xHome) * poisson(j, xAway);
      const h = s.homeGoals + i, a = s.awayGoals + j;
      if (h > a) p1 += p; else if (h === a) px += p; else p2 += p;
    }
  add("ms1", "MS 1", p1);
  add("ms2", "MS 2", p2);
  add("dc1x", "Çifte şans 1X", p1 + px);
  add("dcx2", "Çifte şans X2", px + p2);

  cands.sort((a, b) => b.confidence - a.confidence);
  reasons.push(`Kalan ~${remaining} dk'da beklenen gol ${x.toFixed(2)} (ev ${xHome.toFixed(2)}, dep ${xAway.toFixed(2)})`);
  return { remaining, xHome, xAway, picks: cands, reasons };
}
