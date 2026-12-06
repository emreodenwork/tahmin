"use client";

import { useEffect, useState } from "react";
import type { LiveResult, LiveRow } from "@/app/api/live/route";

// Canlı tahmin: oynanan maçların dakika, skor, kırmızı kart ve şutlarına göre kalan gol tahmini.
// Sadece %75 ve üstü güvenli tahminler gösterilir; sayfa 45 saniyede bir yenilenir.

const Reds = ({ n }: { n: number }) => (n > 0 ? <span className="lv-red" title={`${n} kırmızı kart`}>{"▮".repeat(n)}</span> : null);

function StatRow({ label, h, a }: { label: string; h?: number; a?: number }) {
  if (h == null && a == null) return null;
  const tot = (h ?? 0) + (a ?? 0);
  const pct = tot ? ((h ?? 0) / tot) * 100 : 50;
  return (
    <div className="lv-stat">
      <b>{h ?? 0}</b>
      <div className="lv-sbar">
        <span>{label}</span>
        <div><i style={{ width: `${pct}%` }} /></div>
      </div>
      <b>{a ?? 0}</b>
    </div>
  );
}

function LiveCard({ r }: { r: LiveRow }) {
  const m = r.match;
  const [best, ...rest] = r.analysis.picks;
  const tone = best ? (best.confidence >= 90 ? "hot" : "warm") : "quiet";
  const minute = m.halftime ? "İY" : m.clock || `${m.minute}'`;
  const sub = [m.htHome != null && m.htAway != null ? `İY ${m.htHome}-${m.htAway}` : "", m.league].filter(Boolean).join(" · ");
  return (
    <article className={`pcard lv ${tone}`}>
      <div className="lv-top">
        <div className="lv-main">
          <div className="lv-line">
            <span className="lv-min">{minute}</span>
            <span className="lv-tm">{m.home}<Reds n={m.homeReds} /></span>
            <span className="lv-sc">{m.homeGoals} - {m.awayGoals}</span>
            <span className="lv-tm">{m.away}<Reds n={m.awayReds} /></span>
          </div>
          <small className="lv-sub">{sub}</small>
        </div>
        {best && (
          <div className="pc-score">
            <b>%{best.confidence}</b>
            <small>güven</small>
          </div>
        )}
      </div>

      {best ? (
        <div className="lv-pick">
          <span className="rec-label">Canlı tahmin</span>
          <span className="rchip big">{best.label}</span>
          {rest.slice(0, 3).map((p) => <span key={p.id} className="rchip">{p.label} %{p.confidence}</span>)}
          <p className="lv-why">{r.analysis.reasons.join(" · ")}</p>
        </div>
      ) : (
        <p className="lv-none">Şu an %75 üstü güvenli tahmin yok.</p>
      )}

      <div className="lv-stats">
        <StatRow label="Şut" h={m.homeStats.shots} a={m.awayStats.shots} />
        <StatRow label="İsabetli şut" h={m.homeStats.onTarget} a={m.awayStats.onTarget} />
        <StatRow label="Korner" h={m.homeStats.corners} a={m.awayStats.corners} />
        <StatRow label="Topla oynama %" h={m.homeStats.possession != null ? Math.round(m.homeStats.possession) : undefined} a={m.awayStats.possession != null ? Math.round(m.awayStats.possession) : undefined} />
      </div>
    </article>
  );
}

export default function Canli() {
  const [data, setData] = useState<LiveResult | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 45_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/live", { cache: "no-store" })
      .then((r) => r.json())
      .then((j: LiveResult) => !cancelled && setData(j))
      .catch(() => !cancelled && setData((d) => d ?? { rows: [], notes: ["Canlı maçlar yüklenemedi"], at: "" }));
    return () => {
      cancelled = true;
    };
  }, [tick]);

  const withPick = data?.rows.filter((r) => r.analysis.picks.length) ?? [];
  const others = data?.rows.filter((r) => !r.analysis.picks.length) ?? [];

  return (
    <>
      <div className="hero">
        <h1>Canlı tahmin</h1>
        <p>
          Oynanan maçlarda dakika, skor, kırmızı kartlar ve şutlara bakıp kalan sürede kaç gol çıkacağını
          hesaplar. Sadece %75 ve üstü güvenli tahminler. 45 saniyede bir yenilenir.
        </p>
      </div>
      {data?.notes.map((n) => <div key={n} className="note err">{n}</div>)}
      {!data ? (
        <div className="empty">Canlı maçlar yükleniyor…</div>
      ) : data.rows.length === 0 ? (
        <div className="empty">Şu an oynanan maç yok.</div>
      ) : (
        <div className="plist">
          {withPick.map((r) => <LiveCard key={r.match.id} r={r} />)}
          {withPick.length === 0 && <div className="empty small">Oynanan {others.length} maçta şu an %75 üstü tahmin yok.</div>}
          {others.map((r) => <LiveCard key={r.match.id} r={r} />)}
        </div>
      )}
      <p className="disclaimer center-t">Canlı tahmin Poisson modeliyle hesaplanır. Eğlence için, bahis tavsiyesi değildir.</p>
    </>
  );
}
