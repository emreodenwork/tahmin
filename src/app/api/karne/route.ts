import { NextRequest, NextResponse } from "next/server";
import { getKarne } from "@/lib/backtest";
import { isValidTz } from "@/lib/dates";
import { COOKIE, authEnabled, decodeSession, hasReadKey } from "@/lib/session";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const tzParam = req.nextUrl.searchParams.get("tz");
  const tz = isValidTz(tzParam) ? tzParam : "Europe/Istanbul";
  const k = await getKarne(tz, 30);
  // Üyeler oranları ve EMRE'nin kasada oynadıklarını görmez
  const admin = !authEnabled() || hasReadKey(req) || decodeSession(req.cookies.get(COOKIE)?.value)?.r === "a";
  const out = admin ? k : { ...k, rows: k.rows.map(({ odds: _o, oddsEst: _e, played: _p, ...r }) => r) };
  const res = NextResponse.json(out);
  res.headers.set("Cache-Control", "private, max-age=60");
  return res;
}
