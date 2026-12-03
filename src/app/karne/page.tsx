"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { KarneResult, Tally } from "@/lib/backtest";
import { tz } from "@/lib/useDay";

const pct = (t: Tally) => (t.n ? Math.round((t.hit / t.n) * 100) : 0);

function Bar({ t }: { t: Tally }) {
  const p = pct(t);
  return (
    <div className="kbar" title={`${t.hit}/${t.n}`}>
      <span style={{ width: `${p}%` }} className={p >= 70 ? "good" : p >= 55 ? "mid" : "low"} />
    </div>
  );
}

function Row({ label, t }: { label: string; t: Tally }) {
  return (
    <div className="krow">
      <span className="kl">{label}</span>
      <Bar t={t} />
      <span className="kv">
        <b>%{pct(t)}</b> <small>{t.hit}/{t.n}</small>
      </span>
    </div>
  );
}

const fmt = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "short" });

export default function Karne() {
  const [k, setK] = useState<KarneResult | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/karne?tz=${encodeURIComponent(tz)}`)
      .then((r) => r.json())
      .then(setK)
      .catch(() => setErr("Karne yüklenemedi"));
  }, []);

  if (err) return <div className="empty">{err}</div>;
  if (!k) return <div className="empty">Karne hesaplanıyor…</div>;

  return (
    <>
      <div className="hero">
        <h1>Başarı karnesi</h1>
        <p>
          Karne {fmt(k.from)} tarihinden başladı ({k.days} gün). Her günün Top 10 önerisi maç bittikçe buraya
          işlenir. Algoritmanın gerçekten ne kadar tuttuğunu gösterir.
        </p>
      </div>
      {k.demo && <div className="note">Örnek veri gösteriliyor.</div>}
      {k.notes.map((n) => <div key={n} className="note">{n}</div>)}
      {k.top10.n === 0 && <div className="note">Henüz biten öneri yok. Bugünün maçları bittikçe karne dolacak.</div>}

      <div className="tiles">
        <div className="tile"><small>Günlük Top 10</small><b>%{pct(k.top10)}</b><small>{k.top10.hit}/{k.top10.n} tuttu</small></div>
        <div className="tile"><small>Tüm öneriler</small><b>%{pct(k.allRecs)}</b><small>{k.allRecs.hit}/{k.allRecs.n} tuttu</small></div>
        <div className="tile"><small>Günün 1 numarası</small><b>%{pct({ n: k.best.length, hit: k.best.filter((b) => b.ok).length })}</b><small>{k.best.filter((b) => b.ok).length}/{k.best.length} tuttu</small></div>
        <div className="tile"><small>Gün sayısı</small><b>{k.daily.length}</b><small>maç olan gün</small></div>
      </div>

      <section className="league">
        <h2><span>Güven aralığına göre (tüm öneriler)</span></h2>
        <div className="kbox">
          {k.byBand.filter((b) => b.all.n).map((b) => <Row key={b.band} label={`${b.band} güven`} t={b.all} />)}
        </div>
        <p className="disclaimer">Güven yüksekken tutma oranı da yüksekse model doğru kalibre edilmiş demektir.</p>
      </section>

      <section className="league">
        <h2><span>Öneri tipine göre</span></h2>
        <div className="kbox">
          {k.byMarket.map((m) => (
            <div key={m.market}>
              <Row label={`${m.label} · Top 10`} t={m.top10} />
              <Row label={`${m.label} · tümü`} t={m.all} />
            </div>
          ))}
          {k.signals.map((s) => <Row key={s.market} label={`${s.label} · diğer sinyal`} t={s.all} />)}
        </div>
      </section>

      <section className="league">
        <h2><span>Gün gün Top 10</span></h2>
        <div className="kbox">
          {k.daily.map((d) => <Row key={d.date} label={fmt(d.date)} t={d.top10} />)}
        </div>
      </section>

      <section className="league">
        <h2><span>Her günün 1 numarası</span></h2>
        <div className="kbox">
          {k.best.map((b) => (
            <div key={b.date} className="kbest">
              <span className={`hit-res ${b.ok ? "ok" : "no"}`}>{b.ok ? "✓" : "✗"}</span> <small>{fmt(b.date)}</small> {b.text}
            </div>
          ))}
        </div>
      </section>
      <p className="disclaimer center-t"><Link href="/">‹ Günün önerileri</Link></p>
    </>
  );
}
