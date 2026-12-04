import { NextRequest, NextResponse } from "next/server";
import { getHighlights } from "@/lib/matches";
import { isValidDate, isValidTz } from "@/lib/dates";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const date = req.nextUrl.searchParams.get("date");
  const tzParam = req.nextUrl.searchParams.get("tz");
  if (!isValidDate(date)) return NextResponse.json({ error: "date=YYYY-MM-DD gerekli" }, { status: 400 });
  const tz = isValidTz(tzParam) ? tzParam : "Europe/Istanbul";
  // store=0: sadece bakmak için (ör. gece maçları taraması), karneye kaydetmez
  const store = req.nextUrl.searchParams.get("store") !== "0";
  return NextResponse.json(await getHighlights(date, tz, { store }));
}
