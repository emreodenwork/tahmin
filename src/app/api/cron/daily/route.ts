import { NextRequest, NextResponse } from "next/server";
import { getHighlights } from "@/lib/matches";
import { localDay } from "@/lib/dates";
import { esc, sendTelegram } from "@/lib/telegram";

// Vercel Cron her gün 07:00 UTC'de (İstanbul 10:00) çağırır; bkz. vercel.json
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const TZ = "Europe/Istanbul";

export async function GET(req: NextRequest) {
  // CRON_SECRET tanımlıysa Vercel isteği "Authorization: Bearer <secret>" ile gönderir
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "yetkisiz" }, { status: 401 });
  }
  const date = localDay(new Date(), TZ);
  const hl = await getHighlights(date, TZ);
  const top = hl.picks.filter((p) => p.match.status !== "FINISHED").slice(0, 3);
  const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "";
  const day = new Date(date + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" });
  const lines = [`⚽ <b>Günün Top 3 önerisi</b> · ${esc(day)}`, ""];
  if (!top.length) lines.push("Bugün öneri çıkacak kadar verisi olan maç yok.");
  top.forEach((p, i) => {
    const time = new Date(p.match.utcDate).toLocaleTimeString("tr-TR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
    lines.push(`${i + 1}. <b>${esc(p.match.home)} – ${esc(p.match.away)}</b>`);
    lines.push(`   ${time} · ${esc(p.match.competition)}`);
    lines.push(`   👉 <b>${esc(p.rec.label)}</b> · %${p.rec.confidence} güven`);
    lines.push(`   <i>${esc(p.rec.reasons[0] ?? "")}</i>`);
    lines.push("");
  });
  if (site) lines.push(`Tümü: ${site}`);
  lines.push("Eğlence için, bahis tavsiyesi değildir.");
  try {
    await sendTelegram(lines.join("\n"));
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
  return NextResponse.json({ ok: true, sent: top.length });
}
