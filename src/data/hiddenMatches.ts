/**
 * EMRE'nin istegiyle onerilerden ve karneden cikarilan maclar (tarih + takim adi parcasi).
 * Hem gunun listesinden hem kayitli onerilerden suzulur.
 */
export const HIDDEN_MATCHES: { date: string; team: string }[] = [
  { date: "2026-12-11", team: "magdeburg" },
];

export function isHidden(date: string, home: string, away: string): boolean {
  const t = `${home} ${away}`.toLocaleLowerCase("tr");
  return HIDDEN_MATCHES.some((h) => h.date === date && t.includes(h.team));
}
