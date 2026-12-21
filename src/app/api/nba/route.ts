import { NextRequest, NextResponse } from "next/server";
import { getNbaDay } from "@/lib/nba/service";
import { isValidDate, isValidTz } from "@/lib/dates";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const tzp = q.get("tz");
  const tz = isValidTz(tzp) ? tzp : "Europe/Istanbul";
  const d = q.get("date");
  const date = isValidDate(d) ? d : new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(Date.now() - 10 * 3600_000));
  return NextResponse.json(await getNbaDay(date, tz));
}
