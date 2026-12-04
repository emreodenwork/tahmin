"use client";

import { useEffect, useState } from "react";
import type { KarneResult, Tally } from "@/lib/backtest";
import { tz } from "@/lib/useDay";

const pct = (t: Tally) => (t.n ? Math.round((t.hit / t.n) * 100) : 0);
const fmt = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long" });
const tone = (t: Tally) => (t.n === 0 ? "none" : pct(t) >= 70 ? "good" : pct(t) >= 50 ? "mid" : "low");

/** Başarı halkası */
function Ring({ t }: { t: Tally }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const p = pct(t);
  return (
    <svg className={`ring ${tone(t)}`} viewBox="0 0 128 128" role="img" aria-label={`Başarı yüzde ${p}`}>
      <circle cx="64" cy="64" r={r} className="ring-bg" />
      <circle cx="64" cy="64" r={r} className="ring-fg" strokeDasharray={`${(c * p) / 100} ${c}`} transform="rotate(-90 64 64)" />
      <text x="64" y="64" className="ring-num">%{p}</text>
    </svg>
  );
}

export default function Karne() {
  const [k, setK] = useState<KarneResult | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const load = () =>
      fetch(`/api/karne?tz=${encodeURIComponent(tz)}`)
        .then((r) => r.json())
        .then(setK)
        .catch(() => setErr("Karne yüklenemedi"));
    load();
    const t = setInterval(load, 120_000);
    return () => clearInterval(t);
  }, []);

  if (err) return <div className="empty">{err}</div>;
  if (!k) return <div className="empty">Karne hazırlanıyor…</div>;

  const miss = k.top10.n - k.top10.hit;

  return (
    <div className="kr">
      <header className="kr-head">
        <h1>Karne</h1>
        <p>{fmt(k.from)}’ten bu yana verdiğim tahminler</p>
      </header>

      <section className="kr-hero">
        <Ring t={k.top10} />
        <div className="kr-hero-text">
          <span className="kr-eyebrow">Önerilen maçlar</span>
          <span className="kr-big">
            {k.top10.hit} <small>/ {k.top10.n} tuttu</small>
          </span>
          <span className="kr-sub">Her maçta en güvendiğim tahmin</span>
          <span className="kr-meta">
            <b className="no">{miss} tutmadı</b>
            {k.pending.length > 0 && <> · {k.pending.length} maç bekliyor</>}
          </span>
        </div>
      </section>

      {k.markets.length > 0 && (
        <>
          <h2 className="kr-h2">Tahmin tiplerine göre</h2>
          <div className="kr-grid">
            {k.markets.map((m) => (
              <div key={m.market} className={`kr-card ${tone(m.t)}`}>
                <span className="kr-card-label">{m.label}</span>
                <span className="kr-card-pct">%{pct(m.t)}</span>
                <div className="kr-bar"><span style={{ width: `${pct(m.t)}%` }} /></div>
                <span className="kr-card-count">{m.t.hit} / {m.t.n} tuttu</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
