"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { HighlightsResult } from "@/lib/matches";
import DayBar from "@/components/DayBar";
import PickCard from "@/components/PickCard";
import { useDay, tz, today } from "@/lib/useDay";
import { settledOutcome as ruleOutcome } from "@/lib/ruleOutcome";
import { savePicks } from "@/lib/savedPicks";
import { MIN_PICK } from "@/lib/matchesClient";
import { currentBank } from "@/lib/kasaClient";
import type { Book } from "@/lib/kasa";

export default function Picks() {
  const [date, setDate] = useDay();
  const [hl, setHl] = useState<HighlightsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [showPlayed, setShowPlayed] = useState(false);
  const [tick, setTick] = useState(0);
  const [bank, setBank] = useState<number | undefined>();

  useEffect(() => {
    fetch("/api/kasa", { cache: "no-store" })
      .then((r) => r.json())
      .then((b: Book) => b?.bets && setBank(currentBank(b)))
      .catch(() => undefined);
  }, []);

  // Oynanan maç varken skorlar ve Tuttu/Tutmadı dakikada bir yenilenir
  const anyLive = !!hl?.picks.some((p) => p.match.status === "LIVE");
  useEffect(() => {
    if (!anyLive) return;
    const t = setInterval(() => setTick((x) => x + 1), 60_000);
    return () => clearInterval(t);
  }, [anyLive]);

  useEffect(() => {
    if (!date) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!tick) setLoading(true);
    fetch(`/api/highlights?date=${date}&tz=${encodeURIComponent(tz)}`, { signal: AbortSignal.timeout(75_000) })
      .then((r) => r.json())
      .then((j: HighlightsResult) => !cancelled && setHl(j))
      .catch(() => !cancelled && setHl({ picks: [], scanned: 0, evaluated: 0, notes: ["Öneriler yüklenemedi"] }))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [date, tick]);

  // Görülen Top 10'u tarayıcıda sakla (kaynak sonradan düşse de karnede kalsın)
  useEffect(() => {
    if (hl && date && date <= today() && hl.picks.length) savePicks(date, hl.picks.filter((p) => p.rec.confidence >= MIN_PICK).slice(0, 10));
  }, [hl, date]);

  // Geçmiş günlerde hepsi oynanmış olduğu için bitenler her zaman gösterilir
  const past = !!date && date < today();
  const list = useMemo(() => {
    let ps = (hl?.picks ?? []).filter((p) => p.rec.confidence >= MIN_PICK);
    if (!past && !showPlayed) ps = ps.filter((p) => p.match.status !== "FINISHED");
    // Sunucu zaten en güvenliden en güvensize sıralıyor
    return ps.slice(0, 10);
  }, [hl, past, showPlayed]);

  // Günün en güvenli 2 önerisi "Önerilen" etiketi alır (bitenler gizlense de aynı 2 maç kalır)
  const featured = useMemo(() => new Set((hl?.picks ?? []).filter((p) => p.rec.confidence >= MIN_PICK).slice(0, 2).map((p) => p.matchId)), [hl]);

  const done = list.filter((p) => p.match.status === "FINISHED");
  const won = done.filter((p) => ruleOutcome(p.rec.id, p.match) === true).length;

  return (
    <>
      <DayBar date={date} setDate={setDate} />

      <div className="hero">
        <h1>Günün Top 10 önerisi</h1>
        <p>
          Algoritma günün 10:00–24:00 arasındaki bütün maçlarını tarar. Ev sahibinin iç saha, deplasman
          takımının dış saha maçlarına bakar; son 3 maçı %70, son 10 maçı %30 ağırlıkla hesaplar ve lig
          ortalamasını da katar. Bol gol önerilerini en güvenliden en güvensize sıralar.
        </p>
      </div>

      <div className="tabs">
        {hl && (
          <span className="scan">
            {hl.scanned} maç tarandı, {hl.evaluated} maçta yeterli veri vardı.
            {done.length > 0 && <> Bitenlerde <b>{won}/{done.length}</b> öneri tuttu.</>}
          </span>
        )}
        {!past && (
          <label className="toggle">
            <input type="checkbox" checked={showPlayed} onChange={(e) => setShowPlayed(e.target.checked)} />
            Bitenleri de göster
          </label>
        )}
      </div>
      {hl?.notes.map((n) => <div key={n} className="note">{n}</div>)}

      {loading && !hl ? (
        <div className="empty">Maçlar taranıyor…</div>
      ) : list.length === 0 ? (
        <div className="empty">
          {hl && hl.picks.some((p) => p.rec.confidence >= MIN_PICK)
            ? "Bugünün önerilen maçlarının hepsi bitti."
            : hl && hl.evaluated > 0
              ? "Bugün %75 güvenin üstünde öneri yok."
              : hl && hl.scanned > 0
                ? "Maçlar bulundu ama form verisi alınamadı. Bir dakika sonra sayfayı yenile."
                : "Bu gün için değerlendirilebilecek maç yok."}
        </div>
      ) : (
        <div className={`plist ${loading ? "dim" : ""}`}>
          {list.map((p, i) => <PickCard key={p.matchId} p={p} rank={i + 1} featured={featured.has(p.matchId)} bank={past ? undefined : bank} />)}
        </div>
      )}

      <p className="disclaimer center-t">
        Güven = %85 takımlar (son 3 maç %70 + son 10 maç %30) + %15 lig ortalaması. Eğlence için, bahis
        tavsiyesi değildir. · <Link href="/karne">Başarı karnesi ›</Link> · <Link href="/gece">Gece maçları ›</Link>
      </p>
    </>
  );
}
