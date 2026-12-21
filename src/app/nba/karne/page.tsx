"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { NbaKarneResult, NbaRow } from "@/lib/nba/service";
import { tz } from "@/lib/useDay";

const dayTitle = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });

function Result({ r }: { r: NbaRow }) {
  if (r.ok === true) return <span className="kbadge ok"><i>✓</i>Tuttu</span>;
  if (r.ok === false) return <span className="kbadge no"><i>✕</i>Tutmadı</span>;
  return <span className="kbadge wait"><i>•</i>{r.status === "LIVE" ? "Canlı" : "Bekliyor"}</span>;
}

export default function NbaKarne() {
  const [k, setK] = useState<NbaKarneResult | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const load = () =>
      fetch(`/api/nba/karne?tz=${encodeURIComponent(tz)}`, { cache: "no-store" })
        .then((r) => r.json())
        .then(setK)
        .catch(() => setErr("NBA karnesi yüklenemedi"));
    load();
    const t = setInterval(load, 120_000);
    return () => clearInterval(t);
  }, []);

  if (err) return <div className="empty">{err}</div>;
  if (!k) return <div className="empty">NBA karnesi hazırlanıyor…</div>;

  const { n, hit } = k.tally;
  const wait = k.rows.length - n;
  const acc = n ? (hit / n) * 100 : 0;
  const days = [...new Set(k.rows.map((r) => r.date))];

  return (
    <div className="kt">
      <header className="kt-head">
        <h1>NBA <span>önerileri</span> karnesi</h1>
        <p>Her gün verdiğim NBA önerileri ve sonuçları · <Link href="/nba">Günün önerileri ›</Link></p>
      </header>

      <section className="kt-summary">
        <div className="kt-ring" style={{ ["--p" as string]: `${acc}` }}>
          <div><b>%{Math.round(acc)}</b><span>isabet</span></div>
        </div>
        <div className="kt-side">
          <p className="kt-lead">Verdiğim <b>{n}</b> NBA önerisinin <b className="g">{hit}</b> tanesi tuttu</p>
          <div className="kt-bar" aria-hidden>
            <i className="ok" style={{ flex: hit }} />
            <i className="no" style={{ flex: n - hit }} />
            <i className="wait" style={{ flex: wait }} />
          </div>
          <div className="kt-tiles">
            <div><span>Tuttu</span><b className="g">{hit}</b></div>
            <div><span>Tutmadı</span><b className="r">{n - hit}</b></div>
            <div><span>Bekleyen</span><b>{wait}</b></div>
            {k.byMarket.filter((m) => m.n > 0).map((m) => (
              <div key={m.market}><span>{m.label}</span><b>{m.hit} / {m.n}</b></div>
            ))}
          </div>
        </div>
      </section>
      {k.notes.map((x) => <div key={x} className="note">{x}</div>)}

      {days.map((d) => {
        const list = k.rows.filter((r) => r.date === d);
        const dh = list.filter((r) => r.ok === true).length;
        const dd = list.filter((r) => r.ok != null).length;
        return (
          <section key={d} className="kt-day">
            <h2>{dayTitle(d)} <small>{dd ? `${dh} / ${dd} tuttu` : "sonuç bekleniyor"}</small></h2>
            <div className="kt-table" role="table">
              <div className="kt-tr kt-th" role="row">
                <span>#</span><span>Saat</span><span>Maç</span><span>Seçim</span><span>Güven</span><span>Skor</span><span>Sonuç</span>
              </div>
              {list.map((r, i) => (
                <div key={r.gameId} className="kt-tr" role="row">
                  <span className="kt-n">{i + 1}</span>
                  <span className="kt-time">{time(r.utcDate)}</span>
                  <span className="kt-match"><b>{r.home} – {r.away}</b><small>NBA</small></span>
                  <span className="kt-pick">{r.label}</span>
                  <span className="kt-conf">%{r.confidence}</span>
                  <span className="kt-score">{r.score ?? "–"}</span>
                  <span className="kt-res"><Result r={r} /></span>
                </div>
              ))}
            </div>
          </section>
        );
      })}
      {k.rows.length === 0 && <div className="empty">Henüz NBA önerisi yok.</div>}
    </div>
  );
}
