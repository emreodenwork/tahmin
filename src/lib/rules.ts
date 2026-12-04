import type { Match } from "./types";

// Öne çıkan tahminler için kural seti. Yeni kural eklemek için RULES dizisine bir nesne ekle.
// Her kural iki takımın son N maçına bakar ve tetiklenirse güven puanı ile gerekçe döner.
// Bu bir eğlence aracıdır, istatistiksel bir garanti değildir.

export const FORM_N = 5;

export interface TeamForm {
  name: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  over15: number;
  over25: number;
  under25: number;
  btts: number;
  scored: number;
  conceded: number;
  /** En yeniden eskiye son maçlar */
  matches: Match[];
}

export interface RuleHit {
  id: string;
  label: string;
  short: string;
  /** 0–100 */
  confidence: number;
  /** Kalibrasyondan önceki ham güven */
  raw?: number;
  reasons: string[];
}

interface Rule {
  id: string;
  label: string;
  short: string;
  check(home: TeamForm, away: TeamForm): { confidence: number; reasons: string[] } | null;
}

const n = FORM_N;
const of = (k: number) => `son ${n} maçın ${k}'${suffix(k)}`;
// Türkçe iyelik eki: 1'i 2'si 3'ü 4'ü 5'i
function suffix(k: number) {
  return ({ 0: "ı", 1: "i", 2: "si", 3: "ü", 4: "ü", 5: "i", 6: "sı", 7: "si", 8: "i", 9: "u", 10: "u" } as Record<number, string>)[k] ?? "i";
}

/** Bir takım çok güçlü (strong), diğeri en az orta (min) seviyedeyse tetiklenen ortak kural kalıbı */
function pairRule(
  id: string,
  label: string,
  short: string,
  stat: (t: TeamForm) => number,
  phrase: string,
  { strong, min, bothStrong }: { strong: number; min: number; bothStrong?: number },
): Rule {
  return {
    id,
    label,
    short,
    check(h, a) {
      const sh = stat(h);
      const sa = stat(a);
      const hi = Math.max(sh, sa);
      const lo = Math.min(sh, sa);
      const ok = (hi >= strong && lo >= min) || (bothStrong != null && lo >= bothStrong);
      if (!ok) return null;
      return {
        confidence: Math.round(((sh + sa) / (2 * n)) * 100),
        reasons: [`${h.name}: ${of(sh)} ${phrase}`, `${a.name}: ${of(sa)} ${phrase}`],
      };
    },
  };
}

export const RULES: Rule[] = [
  // EMRE'nin örneği: bir takımın son 5'i de 2.5 üst, rakibinin en az 3'ü 2.5 üst.
  // Ayrıca iki takımın da en az 4'ü 2.5 üstse tetiklenir.
  pairRule("over25", "2.5 Üst ihtimali yüksek", "2.5 Üst", (t) => t.over25, "2.5 üst bitti", {
    strong: 5,
    min: 3,
    bothStrong: 4,
  }),
  pairRule("over15", "1.5 Üst ihtimali yüksek", "1.5 Üst", (t) => t.over15, "1.5 üst bitti", {
    strong: 5,
    min: 4,
  }),
  pairRule("btts", "Karşılıklı gol ihtimali yüksek", "KG Var", (t) => t.btts, "iki takım da gol attı", {
    strong: 5,
    min: 3,
    bothStrong: 4,
  }),
  {
    id: "home",
    label: "Ev sahibi formda, rakip formsuz",
    short: "MS 1",
    check(h, a) {
      if (h.wins < 4 || a.wins > 1) return null;
      return {
        confidence: Math.round(((h.wins + (n - a.wins)) / (2 * n)) * 100),
        reasons: [`${h.name}: ${of(h.wins)} galibiyet`, `${a.name}: son ${n} maçta ${a.wins} galibiyet`],
      };
    },
  },
  {
    id: "away",
    label: "Deplasman formda, ev sahibi formsuz",
    short: "MS 2",
    check(h, a) {
      if (a.wins < 4 || h.wins > 1) return null;
      return {
        confidence: Math.round(((a.wins + (n - h.wins)) / (2 * n)) * 100),
        reasons: [`${a.name}: ${of(a.wins)} galibiyet`, `${h.name}: son ${n} maçta ${h.wins} galibiyet`],
      };
    },
  },
];

export function sameTeam(m: Match, side: "home" | "away", name: string, id?: string) {
  const mid = side === "home" ? m.homeId : m.awayId;
  if (id && mid) return mid === id;
  return (side === "home" ? m.home : m.away) === name;
}

export function teamForm(name: string, id: string | undefined, pool: Match[], before: string): TeamForm {
  const seen = new Set<string>();
  const matches = pool
    .filter(
      (m) =>
        m.status === "FINISHED" &&
        m.homeScore != null &&
        m.awayScore != null &&
        m.utcDate < before &&
        (sameTeam(m, "home", name, id) || sameTeam(m, "away", name, id)),
    )
    .sort((a, b) => b.utcDate.localeCompare(a.utcDate))
    .filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)))
    .slice(0, n);
  const f: TeamForm = { name, played: 0, wins: 0, draws: 0, losses: 0, over15: 0, over25: 0, under25: 0, btts: 0, scored: 0, conceded: 0, matches };
  for (const m of matches) {
    const home = sameTeam(m, "home", name, id);
    const gf = home ? m.homeScore! : m.awayScore!;
    const ga = home ? m.awayScore! : m.homeScore!;
    f.played++;
    f.scored += gf;
    f.conceded += ga;
    if (gf > ga) f.wins++;
    else if (gf === ga) f.draws++;
    else f.losses++;
    if (gf + ga > 1.5) f.over15++;
    if (gf + ga > 2.5) f.over25++;
    else f.under25++;
    if (gf > 0 && ga > 0) f.btts++;
  }
  return f;
}

export interface Pick {
  matchId: string;
  hits: RuleHit[];
  home: TeamForm;
  away: TeamForm;
}

export const GOAL_RULES = new Set(["over25", "over15", "btts"]);

/**
 * Bol gol endeksi (0–100): iki takımın son 5 maçındaki 2.5 üst oranı (%50),
 * karşılıklı gol oranı (%25) ve maç başı toplam gol ortalaması (%25, 4 gol = tam puan).
 */
export function goalIndex(h: TeamForm, a: TeamForm) {
  const o25 = (h.over25 + a.over25) / (h.played + a.played);
  const btts = (h.btts + a.btts) / (h.played + a.played);
  const avg = avgGoals(h, a);
  return Math.round(100 * (0.5 * o25 + 0.25 * btts + 0.25 * Math.min(avg / 4, 1)));
}

/** İki takımın maçlarında maç başı ortalama toplam gol */
export function avgGoals(h: TeamForm, a: TeamForm) {
  return (h.scored + h.conceded + a.scored + a.conceded) / (h.played + a.played);
}

/** Yeterli veri varsa maçı değerlendirir (kural tetiklenmese bile form bilgisini döner) */
export function evaluate(match: Match, allPool: Match[]): Pick | null {
  // Takım kimlikleri kaynağa özel (football-data'daki 99 ile API-Football'daki 99 farklı takımlar),
  // bu yüzden kimlikle arıyorsak sadece aynı kaynağın maçlarına bakılır.
  const pool = match.homeId || match.awayId ? allPool.filter((x) => x.source === match.source) : allPool;
  const home = teamForm(match.home, match.homeId, pool, match.utcDate);
  const away = teamForm(match.away, match.awayId, pool, match.utcDate);
  // Yeterli veri yoksa (sezon başı, kapsam dışı kupa vb.) değerlendirme yapma
  if (home.played < n || away.played < n) return null;
  const hits: RuleHit[] = [];
  for (const r of RULES) {
    const res = r.check(home, away);
    if (res) hits.push({ id: r.id, label: r.label, short: r.short, ...res });
  }
  hits.sort((a, b) => b.confidence - a.confidence);
  return { matchId: match.id, hits, home, away };
}

export interface Recommendation {
  id: "over25" | "over15";
  label: string;
  /** 0–100: iki takımın son maçlarından kaçı bu öneriyle bitmiş */
  confidence: number;
  reasons: string[];
}

/**
 * Her maç için algoritmanın tek ana önerisi. Bol gol odaklı:
 * iki takımın son 10 maçının (5+5) en az %60'ı 2.5 üst bittiyse "2.5 Üst", değilse "1.5 Üst".
 * Güven = o önerinin son 10 maçtaki tutma oranı. Bitince tuttu/tutmadı buna göre işaretlenir.
 */
export function recommend(h: TeamForm, a: TeamForm): Recommendation {
  const total = h.played + a.played;
  const o25 = (h.over25 + a.over25) / total;
  if (o25 >= 0.6) {
    return {
      id: "over25",
      label: "2.5 Üst",
      confidence: Math.round(o25 * 100),
      reasons: [`${h.name}: ${of(h.over25)} 2.5 üst bitti`, `${a.name}: ${of(a.over25)} 2.5 üst bitti`],
    };
  }
  return {
    id: "over15",
    label: "1.5 Üst",
    confidence: Math.round(((h.over15 + a.over15) / total) * 100),
    reasons: [`${h.name}: ${of(h.over15)} 1.5 üst bitti`, `${a.name}: ${of(a.over15)} 1.5 üst bitti`],
  };
}
