import { NextRequest, NextResponse } from "next/server";
import { getNbaDay, stripOdds } from "@/lib/nba/service";
import { isValidDate, isValidTz } from "@/lib/dates";
import { COOKIE, authEnabled, decodeSession, hasReadKey } from "@/lib/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const tzp = q.get("tz");
  const tz = isValidTz(tzp) ? tzp : "Europe/Istanbul";
  const d = q.get("date");
  const date = isValidDate(d) ? d : new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(Date.now() - 10 * 3600_000));
  const res = await getNbaDay(date, tz);
  const admin = !authEnabled() || hasReadKey(req) || decodeSession(req.cookies.get(COOKIE)?.value)?.r === "a";
  return NextResponse.json(admin ? res : { ...res, rows: res.rows.map(stripOdds) });
}
