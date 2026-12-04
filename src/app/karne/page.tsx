"use client";

import { useEffect, useState } from "react";
import type { KarneResult, KarneRow } from "@/lib/backtest";
import { tz } from "@/lib/useDay";

const dayTitle = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
const one = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function Result({ r }: { r: KarneRow }) {
  if (r.ok === true) return <span className="res ok">Tuttu</span>;
  if (r.ok === false) return <span className="res no">Tutmadı</span>;
  return <span className="res wait">{r.live ? "Canlı" : "Bekliyor"}</span>;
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

  const rows = k.rows;
  const done = rows.filter((r) => r.ok != null);
  const hit = done.filter((r) => r.ok).length;
  const miss = done.length - hit;
  const wait = rows.length - done.length;
  const acc = done.length ? (hit / done.length) * 100 : 0;
  const expected = done.length ? done.reduce((t, r) => t + r.confidence, 0) / done.length : 0;
  const withOdds = done.filter((r) => r.odds);
  const avgOdds = withOdds.length ? withOdds.reduce((t, r) => t + r.odds!, 0) / withOdds.length : null;
  const units = withOdds.reduce((t, r) => t + (r.ok ? r.odds! - 1 : -1), 0);

  const days = [...new Set(rows.map((r) => r.date))];

  return (
    <div className="kt">
      <header className="kt-head">
        <h1>Önerilen <span>maçlar</span> karnesi</h1>
        <p>
          {rows.length} öneri · {done.length} sonuçlandı{wait > 0 && <>, {wait} bekliyor</>} · sadece %75 ve üstü güven
        </p>
      </header>

      <section className="kt-summary">
        <div className="kt-big">
          <b>%{one(acc)}</b>
          <span>İSABET · {hit} / {done.length}</span>
        </div>
        <dl className="kt-stats">
          <div><dt>Tuttu / Tutmadı</dt><dd>{hit} / {miss}</dd></div>
          <div><dt>Beklenen isabet</dt><dd>%{one(expected)}</dd></div>
          <div><dt>Bekleyen</dt><dd>{wait}</dd></div>
          {avgOdds != null && (
            <>
              <div><dt>Ort. oran</dt><dd>{avgOdds.toFixed(2)}</dd></div>
              <div><dt>Öneri başı 1 birim</dt><dd className={units >= 0 ? "pos" : "neg"}>{units >= 0 ? "+" : ""}{units.toFixed(2)} birim</dd></div>
              <div><dt>Getiri</dt><dd className={units >= 0 ? "pos" : "neg"}>%{one((units / withOdds.length) * 100)}</dd></div>
            </>
          )}
        </dl>
      </section>

      {days.map((d) => {
        const list = rows.filter((r) => r.date === d);
        const dh = list.filter((r) => r.ok === true).length;
        const dd = list.filter((r) => r.ok != null).length;
        return (
          <section key={d} className="kt-day">
            <h2>
              {dayTitle(d)} <small>{dd ? `${dh} / ${dd} tuttu` : "sonuç bekleniyor"}</small>
            </h2>
            <div className="kt-table" role="table">
              <div className="kt-tr kt-th" role="row">
                <span>#</span><span>Saat</span><span>Maç</span><span>Seçim</span><span>Oran</span><span>Güven</span><span>Skor</span><span>Sonuç</span>
              </div>
              {list.map((r, i) => (
                <div key={r.home + r.utcDate} className="kt-tr" role="row">
                  <span className="kt-n">{i + 1}</span>
                  <span className="kt-time">{time(r.utcDate)}</span>
                  <span className="kt-match">
                    <b>{r.home} – {r.away}</b>
                    <small>{r.competition}</small>
                  </span>
                  <span className="kt-pick">{r.label}</span>
                  <span className="kt-odds">{r.odds ? r.odds.toFixed(2) : "–"}</span>
                  <span className="kt-conf">%{r.confidence}</span>
                  <span className="kt-score">{r.score ?? "–"}</span>
                  <span className="kt-res"><Result r={r} /></span>
                </div>
              ))}
            </div>
          </section>
        );
      })}
      {rows.length === 0 && <div className="empty">Henüz öneri yok.</div>}
    </div>
  );
}
