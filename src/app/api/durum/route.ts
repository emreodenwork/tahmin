import { NextResponse } from "next/server";
import { getJSON, pingStore, readPicks } from "@/lib/store";
import { localDay } from "@/lib/dates";
import type { OddsEvent } from "@/lib/providers/oddsApi";

export const dynamic = "force-dynamic";

/** Kayıt deposunun çalışıp çalışmadığını ve bugün kaç önerinin saklandığını gösterir */
export async function GET() {
  const today = localDay(new Date(), "Europe/Istanbul");
  const [depo, picks] = await Promise.all([pingStore(), readPicks(today)]);
  const oranKredisi = process.env.ODDS_API_KEY ? await getJSON<string>("odds:remaining").catch(() => null) : "anahtar yok";
  const day = new Date().toISOString().slice(0, 10);
  const cached = await getJSON<{ at: number; events: OddsEvent[]; errors?: string[] }>(`odds:v4:${day}`).catch(() => null);
  const oranlar = cached
    ? {
        alindi: new Date(cached.at).toISOString(),
        mac: cached.events.length,
        hatalar: cached.errors,
        ornek: cached.events.slice(0, 40).map((e) => `${e.home} - ${e.away} ${e.commence.slice(11, 16)} [${Object.keys(e.totals).join(",")}] ${e.h2h?.home ?? ""}`),
      }
    : null;
  return NextResponse.json({ depo, bugun: today, kayitliOneri: picks.length, oranKredisi, oranlar, oneriOranlari: picks.map((p) => `${p.home} ${p.label} ${p.odds ?? "-"}`) });
}
