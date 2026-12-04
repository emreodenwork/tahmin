import { NextResponse } from "next/server";
import { getJSON, pingStore, readPicks } from "@/lib/store";
import { localDay } from "@/lib/dates";

export const dynamic = "force-dynamic";

/** Kayıt deposunun çalışıp çalışmadığını ve bugün kaç önerinin saklandığını gösterir */
export async function GET() {
  const today = localDay(new Date(), "Europe/Istanbul");
  const [depo, picks] = await Promise.all([pingStore(), readPicks(today)]);
  const oranKredisi = process.env.ODDS_API_KEY ? await getJSON<string>("odds:remaining").catch(() => null) : "anahtar yok";
  return NextResponse.json({ depo, bugun: today, kayitliOneri: picks.length, oranKredisi });
}
