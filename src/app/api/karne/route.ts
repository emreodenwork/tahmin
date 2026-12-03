import { NextRequest, NextResponse } from "next/server";
import { getKarne } from "@/lib/backtest";
import { isValidTz } from "@/lib/dates";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const tzParam = req.nextUrl.searchParams.get("tz");
  const tz = isValidTz(tzParam) ? tzParam : "Europe/Istanbul";
  const res = NextResponse.json(await getKarne(tz, 30));
  // Bugünün maçları bittikçe karne değişir; CDN'de 2 dakika sakla
  res.headers.set("Cache-Control", "public, s-maxage=120, stale-while-revalidate=600");
  return res;
}
