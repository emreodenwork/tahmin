"use client";

import { useEffect, useState } from "react";
import type { LiveResult, LiveRow } from "@/app/api/live/route";

// Canlı tahmin: oynanan maçların dakika, skor, kırmızı kart ve şutlarına göre kalan gol tahmini.
// Sadece %75 ve üstü güvenli tahminler gösterilir; sayfa 45 saniyede bir yenilenir.

const Reds = ({ n }: { n: number }) => (n > 0 ? <span className="lv-red" title={`${n} kırmızı kart`}>{"▮".repeat(n)}</span> : null);

function StatRow({ label, h, a }: { label: string; h?: number; a?: number }) {
  if (h == null && a == null) return null;
  const tot = (h ?? 0) + (a ?? 0) || 1;
  return (
    <div className="lv-stat">
      <b>{h ?? "-"}</b>
      <div className="lv-bar"><i style={{ width: `${((h ?? 0) / tot) * 100}%` }} /></div>
      <span>{label}</span>
      <div className="lv-bar r"><i style={{ width: `${((a ?? 0) / tot) * 100}%` }} /></div>
      <b>{a ?? "-"}</b>
    </div>
  );
}

function LiveCard({ r }: { r: LiveRow }) {
  const m = r.match;
  const [best, ...rest] = r.analysis.picks;
  const tone = best ? (best.confidence >= 90 ? "hot" : "warm") : "quiet";
  return (
    <article className={`pcard lv ${tone}`}>
      <div className="lv-head">
        <span className="live">● {m.clock || `${m.minute}'`}</span>
        <small>{m.league}</small>
      </div>
      <div className="lv-score">
        <span className="lv-team">{m.home} <Reds n={m.homeReds} /></span>
        <b>{m.homeGoals} - {m.awayGoals}</b>
        <span className="lv-team r"><Reds n={m.awayReds} /> {m.away}</span>
      </div>
      <StatRow label="Şut" h={m.homeStats.shots} a={m.awayStats.shots} />
      <StatRow label="İsabetli" h={m.homeStats.onTarget} a={m.awayStats.onTarget} />
      <StatRow label="Korner" h={m.homeStats.corners} a={m.awayStats.corners} />

      {best ? (
        <>
          <div className="pc-rec">
            <span className="rec-label">Canlı tahmin</span>
            <span className="rchip big">{best.label}</span>
            <span className="lv-conf">%{best.confidence} <small>güven</small></span>
          </div>
          {rest.length > 0 && (
            <div className="pc-extra">
              <span className="rec-label">Diğer</span>
              {rest.slice(0, 4).map((p) => <span key={p.id} className="rchip">{p.label} %{p.confidence}</span>)}
            </div>
          )}
          <ul className="pc-reasons">{r.analysis.reasons.map((x) => <li key={x}>{x}</li>)}</ul>
        </>
      ) : (
        <p className="lv-none">Şu an %75 üstü güvenli tahmin yok.</p>
      )}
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
