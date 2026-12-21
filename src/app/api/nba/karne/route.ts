import { NextRequest, NextResponse } from "next/server";
import { getNbaKarne } from "@/lib/nba/service";
import { isValidTz } from "@/lib/dates";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const tzp = req.nextUrl.searchParams.get("tz");
  return NextResponse.json(await getNbaKarne(isValidTz(tzp) ? tzp : "Europe/Istanbul", 30));
}
