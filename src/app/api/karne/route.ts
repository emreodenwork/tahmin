import { NextRequest, NextResponse } from "next/server";
import { getKarne } from "@/lib/backtest";
import { isValidTz } from "@/lib/dates";

export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const tzParam = req.nextUrl.searchParams.get("tz");
  const tz = isValidTz(tzParam) ? tzParam : "Europe/Istanbul";
  const res = NextResponse.json(await getKarne(tz, 30));
  // Karne günde birkaç kez değişir; CDN'de 1 saat sakla
  res.headers.set("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  return res;
}
