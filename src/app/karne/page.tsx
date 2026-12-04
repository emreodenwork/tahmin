"use client";

import { useEffect, useState } from "react";
import type { KarneResult, Tally } from "@/lib/backtest";
import { tz } from "@/lib/useDay";

const pct = (t: Tally) => (t.n ? Math.round((t.hit / t.n) * 100) : 0);
const fmt = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long" });

function Box({ title, t, main }: { title: string; t: Tally; main?: boolean }) {
  const p = pct(t);
  return (
    <div className={`kbox2 ${main ? "main" : ""}`}>
      <span className="kb-title">{title}</span>
      <span className="kb-count">
        <b>{t.hit}</b>/{t.n}
      </span>
      <span className={`kb-pct ${t.n === 0 ? "" : p >= 70 ? "good" : p >= 55 ? "mid" : "low"}`}>%{p}</span>
    </div>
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
  if (!k) return <div className="empty">Karne hesaplanıyor…</div>;

  return (
    <>
      <div className="simple-head">
        <h1>Karne</h1>
        <small>{fmt(k.from)}’ten beri</small>
      </div>
      <div className="kgrid">
        <Box title="Önerilen maçlar" t={k.top10} main />
        {k.markets.map((m) => (
          <Box key={m.market} title={m.label} t={m.t} />
        ))}
      </div>
      {k.pending.length > 0 && <p className="muted-line">{k.pending.length} önerinin sonucu bekleniyor.</p>}
    </>
  );
}
