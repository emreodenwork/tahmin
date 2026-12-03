import { NextRequest, NextResponse } from "next/server";
import { getKarne } from "@/lib/backtest";
import { isValidTz } from "@/lib/dates";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const tzParam = req.nextUrl.searchParams.get("tz");
  const tz = isValidTz(tzParam) ? tzParam : "Europe/Istanbul";
  const res = NextResponse.json(await getKarne(tz, 30));
  // Bugünün maçları bittikçe karne değişir; CDN'de 10 dakika sakla
  res.headers.set("Cache-Control", "public, s-maxage=600, stale-while-revalidate=3600");
  return res;
}
