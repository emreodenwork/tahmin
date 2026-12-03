"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import type { Match, MatchDetail } from "@/lib/types";
import { usePredictions, syncResults } from "@/lib/predictions";
import { resultFor, summarize, formPoints, type Summary, type Team } from "@/lib/teamStats";
import MatchRow from "@/components/MatchRow";

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

function FormPills({ form }: { form: string[] }) {
  return (
    <div className="form">
      {form.map((r, i) => (
        <span key={i} className={`pill ${r}`}>{r}</span>
      ))}
    </div>
  );
}

function MatchList({ matches, team }: { matches: Match[]; team?: Team }) {
  if (!matches.length) return <div className="empty small">Veri yok.</div>;
  return (
    <div className="mlist">
      {matches.map((m) => {
        const r = team ? resultFor(m, team) : null;
        return (
          <div className="mline" key={m.id}>
            <span className="d">{fmtDate(m.utcDate)}</span>
            <span className="t h">{m.home}</span>
            <b className="s">{m.homeScore}-{m.awayScore}</b>
            <span className="t">{m.away}</span>
            {r ? <span className={`pill ${r.res}`}>{r.res}</span> : <span className="c">{m.competition}</span>}
          </div>
        );
      })}
    </div>
  );
}

function CompareRow({ label, a, b, better = "high" }: { label: string; a: number | string; b: number | string; better?: "high" | "low" | "none" }) {
  const na = Number(a), nb = Number(b);
  const win = better === "none" || na === nb ? 0 : (better === "high" ? na > nb : na < nb) ? 1 : 2;
  return (
    <div className="crow">
      <span className={win === 1 ? "lead" : ""}>{a}</span>
      <small>{label}</small>
      <span className={win === 2 ? "lead" : ""}>{b}</span>
    </div>
  );
}

const avg = (n: number, d: number) => (d ? (n / d).toFixed(1) : "0");
const pct = (n: number, d: number) => (d ? `%${Math.round((n / d) * 100)}` : "-");

function Compare({ h, a }: { h: Summary; a: Summary }) {
  return (
    <div className="compare">
      <CompareRow label="Form puanı (son 10)" a={formPoints(h)} b={formPoints(a)} />
      <CompareRow label="Galibiyet" a={h.w} b={a.w} />
      <CompareRow label="Beraberlik" a={h.d} b={a.d} better="none" />
      <CompareRow label="Mağlubiyet" a={h.l} b={a.l} better="low" />
      <CompareRow label="Attığı gol (ort.)" a={avg(h.gf, h.played)} b={avg(a.gf, a.played)} />
      <CompareRow label="Yediği gol (ort.)" a={avg(h.ga, h.played)} b={avg(a.ga, a.played)} better="low" />
      <CompareRow label="Gol yemediği maç" a={h.cleanSheets} b={a.cleanSheets} />
      <CompareRow label="KG var" a={pct(h.btts, h.played)} b={pct(a.btts, a.played)} better="none" />
      <CompareRow label="2,5 üst" a={pct(h.over25, h.played)} b={pct(a.over25, a.played)} better="none" />
    </div>
  );
}

export default function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: rawId } = use(params);
  const id = decodeURIComponent(rawId);
  const [d, setD] = useState<MatchDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const preds = usePredictions();

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const res = await fetch(`/api/match/${encodeURIComponent(id)}`);
        const json = await res.json();
        if (cancelled) return;
        if (!res.ok) throw new Error(json.error || "Yüklenemedi");
        setD(json);
        syncResults([json.match]);
        // Canlıysa 30 sn'de bir, değilse 5 dk'da bir yenile
        timer = setTimeout(load, json.match.status === "LIVE" ? 30_000 : 300_000);
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : "Yüklenemedi");
      }
    };
    load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [id]);

  if (err) return <div className="empty">{err} · <Link href="/">Maçlara dön</Link></div>;
  if (!d) return <div className="empty">Yükleniyor…</div>;

  const m = d.match;
  const home: Team = { name: m.home, id: m.homeId };
  const away: Team = { name: m.away, id: m.awayId };
  const hs = summarize(d.homeLast, home);
  const as = summarize(d.awayLast, away);
  const h2h = summarize(d.h2h, home);

  return (
    <>
      <p className="back"><Link href="/">‹ Maçlar</Link></p>
      <div className="mhead">
        <div className="comp">{m.country ? `${m.country} · ` : ""}{m.competition}</div>
        <div className="kick">
          {new Date(m.utcDate).toLocaleString("tr-TR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}
        </div>
      </div>
      <section className="league">
        <MatchRow m={m} pred={preds[m.id]} link={false} />
      </section>

      {d.notes.map((n) => <div key={n} className="note">{n}</div>)}

      <section className="league">
        <h2><span>Aralarındaki maçlar</span><span>{h2h.played}</span></h2>
        {h2h.played > 0 && (
          <div className="h2hbar">
            <div><b>{h2h.w}</b><small>{m.home}</small></div>
            <div><b>{h2h.d}</b><small>Beraberlik</small></div>
            <div><b>{h2h.l}</b><small>{m.away}</small></div>
          </div>
        )}
        <MatchList matches={d.h2h} />
      </section>

      <section className="league">
        <h2><span>Son 10 maç karşılaştırması</span></h2>
        <div className="crow head">
          <span>{m.home}</span><small /><span>{m.away}</span>
        </div>
        <div className="crow">
          <FormPills form={hs.form} /><small>Form (yeniden eskiye)</small><FormPills form={as.form} />
        </div>
        <Compare h={hs} a={as} />
      </section>

      <div className="two">
        <section className="league">
          <h2><span>{m.home} · son maçlar</span><span>{hs.played}</span></h2>
          <MatchList matches={d.homeLast} team={home} />
        </section>
        <section className="league">
          <h2><span>{m.away} · son maçlar</span><span>{as.played}</span></h2>
          <MatchList matches={d.awayLast} team={away} />
        </section>
      </div>
    </>
  );
}
