import type { Bet, Book } from "./kasa";

export const betProfit = (x: Bet) => (x.ok === true ? x.stake * (x.odds - 1) : x.ok === false ? -x.stake : 0);

/** Güncel kasa: başlangıç + sonuçlanan kâr/zarar − bekleyen basışlar */
export function currentBank(b: Book): number {
  const net = b.bets.reduce((t, x) => t + betProfit(x), 0);
  const open = b.bets.filter((x) => x.ok == null).reduce((t, x) => t + x.stake, 0);
  return b.start + net - open;
}
