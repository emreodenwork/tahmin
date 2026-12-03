import { NextRequest, NextResponse } from "next/server";
import { getMatches } from "@/lib/matches";
import { isValidDate, isValidTz } from "@/lib/dates";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const date = req.nextUrl.searchParams.get("date");
  const tzParam = req.nextUrl.searchParams.get("tz");
  if (!isValidDate(date)) {
    return NextResponse.json({ error: "date=YYYY-MM-DD gerekli" }, { status: 400 });
  }
  const tz = isValidTz(tzParam) ? tzParam : "Europe/Istanbul";
  const result = await getMatches(date, tz);
  return NextResponse.json(result);
}
