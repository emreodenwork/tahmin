import { NextRequest, NextResponse } from "next/server";
import { getNbaKarne, stripOdds } from "@/lib/nba/service";
import { isValidTz } from "@/lib/dates";
import { COOKIE, authEnabled, decodeSession, hasReadKey } from "@/lib/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const tzp = req.nextUrl.searchParams.get("tz");
  const k = await getNbaKarne(isValidTz(tzp) ? tzp : "Europe/Istanbul", 30);
  const admin = !authEnabled() || hasReadKey(req) || decodeSession(req.cookies.get(COOKIE)?.value)?.r === "a";
  return NextResponse.json(admin ? k : { ...k, rows: k.rows.map(stripOdds) });
}
