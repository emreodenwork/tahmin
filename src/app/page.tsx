"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { HighlightsResult } from "@/lib/matches";
import DayBar from "@/components/DayBar";
import PickCard from "@/components/PickCard";
import { useDay, tz } from "@/lib/useDay";

type Mode = "goals" | "rules";

export default function Picks() {
  const [date, setDate] = useDay();
  const [hl, setHl] = useState<HighlightsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<Mode>("goals");
  const [showPlayed, setShowPlayed] = useState(true);

  useEffect(() => {
    if (!date) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    fetch(`/api/highlights?date=${date}&tz=${encodeURIComponent(tz)}`)
      .then((r) => r.json())
      .then((j: HighlightsResult) => !cancelled && setHl(j))
      .catch(() => !cancelled && setHl({ picks: [], scanned: 0, evaluated: 0, notes: ["Öneriler yüklenemedi"] }))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [date]);

  const list = useMemo(() => {
    let ps = hl?.picks ?? [];
    if (!showPlayed) ps = ps.filter((p) => p.match.status !== "FINISHED");
    if (mode === "goals") return [...ps].sort((a, b) => b.goalIndex - a.goalIndex || b.score - a.score).slice(0, 10);
    return ps.filter((p) => p.hits.length).sort((a, b) => b.score - a.score).slice(0, 10);
  }, [hl, mode, showPlayed]);

  return (
    <>
      <DayBar date={date} setDate={setDate} />

      <div className="hero">
        <h1>Günün Top 10 önerisi</h1>
        <p>
          Algoritma günün bütün maçlarını tarar, iki takımın son 5 maçına bakar ve en güçlü istatistik
          sinyallerini sıralar.
        </p>
      </div>

      <div className="tabs">
        <button className={`chip ${mode === "goals" ? "on" : ""}`} onClick={() => setMode("goals")}>
          ⚽ Bol gol
        </button>
        <button className={`chip ${mode === "rules" ? "on" : ""}`} onClick={() => setMode("rules")}>
          📋 Tüm kurallar
        </button>
        <label className="toggle">
          <input type="checkbox" checked={showPlayed} onChange={(e) => setShowPlayed(e.target.checked)} />
          Oynanmışları da göster
        </label>
      </div>

      {hl && (
        <p className="scan">
          {hl.scanned} maç tarandı, {hl.evaluated} maçta yeterli veri vardı.
          {hl.scanned > hl.evaluated && " Diğerlerinde iki takımın da son 5 maçı bulunamadı (kapsam dışı lig veya kupa)."}
        </p>
      )}
      {hl?.notes.map((n) => <div key={n} className="note err">{n}</div>)}

      {loading && !hl ? (
        <div className="empty">Maçlar taranıyor…</div>
      ) : list.length === 0 ? (
        <div className="empty">
          {mode === "rules" ? "Bu gün hiçbir kural tetiklenmedi." : "Bu gün için değerlendirilebilecek maç yok."}
        </div>
      ) : (
        <div className={`plist ${loading ? "dim" : ""}`}>
          {list.map((p, i) => <PickCard key={p.matchId} p={p} rank={i + 1} mode={mode} />)}
        </div>
      )}

      <p className="disclaimer center-t">
        Bol gol endeksi: 2.5 üst oranı %50, karşılıklı gol oranı %25, maç başı gol ortalaması %25 ağırlıklı.
        Eğlence için, bahis tavsiyesi değildir. · <Link href="/maclar">Tüm maçlar ›</Link>
      </p>
    </>
  );
}
