export type MatchStatus = "SCHEDULED" | "LIVE" | "FINISHED" | "POSTPONED";

export interface Match {
  /** Kaynağa göre benzersiz kimlik, ör. "fd:12345" */
  id: string;
  source: string;
  competition: string;
  country?: string;
  utcDate: string;
  status: MatchStatus;
  home: string;
  away: string;
  /** Kaynağın kendi takım kimlikleri */
  homeId?: string;
  awayId?: string;
  /** Kaynağın lig kimliği ve sezonu (form verisi toplarken kullanılır) */
  leagueId?: string;
  season?: string;
  homeLogo?: string;
  awayLogo?: string;
  homeScore: number | null;
  awayScore: number | null;
  /** İlk yarı skoru (kaynak veriyorsa) */
  htHome?: number | null;
  htAway?: number | null;
}

export interface Provider {
  name: string;
  /** Anahtar vb. ayarlıysa true */
  enabled(): boolean;
  /** Verilen yerel gün için maçları döner (tz: IANA saat dilimi) */
  getMatches(date: string, tz: string): Promise<Match[]>;
  /** Kaynağın kendi maç kimliğiyle (önek olmadan) maç detayı */
  getDetail?(nativeId: string): Promise<MatchDetail>;
  /**
   * Günün maçlarındaki takımların son maçlarını hesaplamak için, az istekle toplanmış
   * bitmiş maç havuzu. Takım başına istek atmak yerine toplu çekilir.
   */
  getRecentPool?(
    date: string,
    today: Match[],
    opts?: { historyDays?: number; always?: boolean },
  ): Promise<{ pool: Match[]; notes: string[] }>;
}

export interface MatchDetail {
  match: Match;
  /** İki takımın birbiriyle son maçları (yeniden eskiye) */
  h2h: Match[];
  /** Ev sahibinin son 10 maçı (yeniden eskiye) */
  homeLast: Match[];
  awayLast: Match[];
  /** Kaynak bazı bölümleri vermiyorsa açıklama */
  notes: string[];
}
