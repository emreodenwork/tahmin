export const POINTS = { exact: 3, outcome: 1 } as const;

export type Verdict = "exact" | "outcome" | "miss";

function sign(n: number) {
  return n > 0 ? 1 : n < 0 ? -1 : 0;
}

export function judge(ph: number, pa: number, rh: number, ra: number): Verdict {
  if (ph === rh && pa === ra) return "exact";
  if (sign(ph - pa) === sign(rh - ra)) return "outcome";
  return "miss";
}

export function pointsFor(v: Verdict): number {
  return v === "exact" ? POINTS.exact : v === "outcome" ? POINTS.outcome : 0;
}
