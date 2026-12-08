// Twitter paylaşım görseli (sadece yönetici): /api/admin/paylas?tur=tahmin|sonuc&date=YYYY-MM-DD
import { NextRequest, NextResponse } from "next/server";
import { getHighlights } from "@/lib/matches";
import { getKarne } from "@/lib/backtest";
import { MIN_PICK } from "@/lib/matchesClient";
import { isValidDate, localDay } from "@/lib/dates";
import { renderShare, type ShareRow } from "@/lib/shareImage";

export const maxDuration = 60;
const TZ = "Europe/Istanbul";

const hhmm = (iso: string) => new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(iso));

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const today = localDay(new Date(), TZ);
  const date = sp.get("date") || today;
  if (!isValidDate(date)) return NextResponse.json({ error: "date=YYYY-MM-DD gerekli" }, { status: 400 });
  const kind = sp.get("tur") === "sonuc" ? "sonuc" : "tahmin";

  let rows: ShareRow[];
  if (kind === "tahmin") {
    const h = await getHighlights(date, TZ);
    rows = h.picks
      .filter((p) => p.rec.confidence >= MIN_PICK)
      .slice(0, 10)
      .sort((a, b) => a.match.utcDate.localeCompare(b.match.utcDate))
      .map((p) => ({
        time: hhmm(p.match.utcDate),
        home: p.match.home,
        away: p.match.away,
        competition: p.match.competition,
        label: p.rec.label,
        confidence: p.rec.confidence,
      }));
  } else {
    const back = Math.round((Date.parse(today) - Date.parse(date)) / 86400000);
    if (back < 0 || back > 29) return NextResponse.json({ error: "Son 30 gün" }, { status: 400 });
    const k = await getKarne(TZ, back + 1);
    rows = k.rows
      .filter((r) => r.date === date && r.confidence >= MIN_PICK)
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, 10)
      .map((r) => ({ home: r.home, away: r.away, competition: r.competition, label: r.label, confidence: r.confidence, score: r.score, ok: r.live ? null : r.ok }));
  }

  if (sp.get("json")) return NextResponse.json({ date, kind, rows }, { headers: { "Cache-Control": "no-store" } });
  const img = await renderShare(kind, date, rows, { locked: kind === "tahmin" && !!sp.get("kilit"), frozen: kind === "tahmin" && !!sp.get("buz") });
  img.headers.set("Cache-Control", "no-store");
  if (sp.get("indir")) img.headers.set("Content-Disposition", `attachment; filename="ustakil-${sp.get("buz") ? "buzlu" : sp.get("kilit") ? "bulten" : kind}-${date}.png"`);
  return img;
}
