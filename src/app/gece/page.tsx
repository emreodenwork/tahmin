"use client";

import { useEffect, useState } from "react";
import type { HighlightPick, HighlightsResult } from "@/lib/matches";
import type { Book } from "@/lib/kasa";
import PickCard from "@/components/PickCard";
import { MIN_PICK } from "@/lib/matchesClient";
import { currentBank } from "@/lib/kasaClient";

// Gece maçları: İstanbul saatiyle şimdiden sabah 06:00'ya kadar başlayanlar.
// Günlük liste 10:00–24:00 olduğu için bu maçlar orada görünmez; burada karneye kaydedilmeden taranır.
const NZ = "Pacific/Auckland"; // 10:00–24:00 NZ = İstanbul gecesini kapsar
const ymd = (d: Date, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

function nightEnd(now: Date): number {
  // Bir sonraki İstanbul 06:00 (UTC+3 → 03:00 UTC)
  const end = new Date(now);
  end.setUTCHours(3, 0, 0, 0);
  if (end.getTime() <= now.getTime()) end.setUTCDate(end.getUTCDate() + 1);
  return end.getTime();
}

export default function Gece() {
  const [picks, setPicks] = useState<HighlightPick[] | null>(null);
  const [bank, setBank] = useState<number | undefined>();
  const [info, setInfo] = useState("");

  useEffect(() => {
    const now = new Date();
    const end = nightEnd(now);
    fetch(`/api/highlights?date=${ymd(now, NZ)}&tz=${encodeURIComponent(NZ)}&store=0`)
      .then((r) => r.json())
      .then((j: HighlightsResult) => {
        const inWindow = j.picks.filter((p) => {
          const t = Date.parse(p.match.utcDate);
          return t <= end && t >= now.getTime() - 2 * 3600_000 && p.match.status !== "FINISHED";
        });
        setInfo(`${inWindow.length ? "" : "Bu gece "}${j.scanned} maç tarandı`);
        setPicks(inWindow.filter((p) => p.rec.confidence >= MIN_PICK));
      })
      .catch(() => setPicks([]));
    fetch("/api/kasa", { cache: "no-store" })
      .then((r) => r.json())
      .then((b: Book) => b?.bets && setBank(currentBank(b)))
      .catch(() => undefined);
  }, []);

  return (
    <>
      <div className="hero">
        <h1>Gece maçları</h1>
        <p>Şimdiden sabah 06:00&apos;ya kadar başlayan maçlar. Sadece %75 ve üstü güvenli öneriler. Karneye sayılmaz.</p>
      </div>
      {picks == null ? (
        <div className="empty">Gece maçları taranıyor…</div>
      ) : picks.length === 0 ? (
        <div className="empty">Bu gece %75 üstü güvenli maç yok. {info}.</div>
      ) : (
        <div className="plist">
          {picks.map((p, i) => <PickCard key={p.matchId} p={p} rank={i + 1} bank={bank} />)}
        </div>
      )}
    </>
  );
}
