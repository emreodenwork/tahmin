"use client";

import { useEffect, useState } from "react";
import type { HighlightsResult, HighlightPick } from "@/lib/matches";
import type { Book, Bet } from "@/lib/kasa";
import { tz, today } from "@/lib/useDay";
import { MIN_PICK, stakePlan } from "@/lib/matchesClient";
import { currentBank } from "@/lib/kasaClient";

const tl = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + " ₺";
const fmt = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
const profit = (x: Bet) => (x.ok === true ? x.stake * (x.odds - 1) : x.ok === false ? -x.stake : 0);

// Bir maç için seçilebilecek tipler: ana öneri ve %75 üstü diğer sinyaller
const tips = (p: HighlightPick) => [
  { id: p.rec.id as string, label: p.rec.label, conf: p.rec.confidence },
  ...p.hits.filter((h) => h.confidence >= MIN_PICK && h.id !== p.rec.id).map((h) => ({ id: h.id as string, label: h.short, conf: h.confidence })),
];

async function post(body: unknown): Promise<Book> {
  const r = await fetch("/api/kasa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "Kaydedilemedi");
  return j;
}

export default function Kasa() {
  const [book, setBook] = useState<Book | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [picks, setPicks] = useState<HighlightPick[]>([]);
  const [sel, setSel] = useState("");
  const [odds, setOdds] = useState("");
  const [tip, setTip] = useState("");
  const [stake, setStake] = useState("");
  const [stakeTouched, setStakeTouched] = useState(false);
  // Önerilen basış: güven ve orana göre güncel kasanın %10 / %15 / %25'i
  const suggest = (p: HighlightPick | undefined, tipId: string, oddsText: string) => {
    if (!p || !book || stakeTouched) return;
    const t = tips(p).find((x) => x.id === tipId) ?? tips(p)[0];
    const o = Number(oddsText.replace(",", ".")) || (t.id === p.rec.id ? p.odds?.rec : undefined);
    const plan = stakePlan(t.conf, o, currentBank(book));
    if (plan) setStake(String(plan.amount));
  };

  useEffect(() => {
    const load = () =>
      fetch("/api/kasa", { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => (j.error ? setErr(j.error) : setBook(j)))
        .catch(() => setErr("Kasa yüklenemedi"));
    load();
    // Bekleyen maç varken sonuç dakikada bir kontrol edilir
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!adding || picks.length) return;
    fetch(`/api/highlights?date=${today()}&tz=${encodeURIComponent(tz)}`)
      .then((r) => r.json())
      .then((j: HighlightsResult) => setPicks(j.picks.filter((p) => p.match.status !== "FINISHED" && p.rec.confidence >= MIN_PICK)))
      .catch(() => undefined);
  }, [adding, picks.length]);

  const run = (body: unknown) => post(body).then(setBook).catch((e) => setErr(e.message));

  const add = () => {
    const p = picks.find((x) => x.matchId === sel);
    const o = Number(odds.replace(",", "."));
    const s = Number(stake.replace(",", "."));
    if (!p || !(o > 1) || !(s > 0)) return;
    const m = tips(p).find((t) => t.id === tip) ?? tips(p)[0];
    run({
      action: "add",
      bet: { matchId: p.matchId, date: today(), utcDate: p.match.utcDate, home: p.match.home, away: p.match.away, market: m.id, label: m.label, odds: o, stake: s },
    }).then(() => {
      setAdding(false);
      setSel("");
      setTip("");
      setStakeTouched(false);
      setOdds("");
      setStake("");
    });
  };

  if (err && !book) return <div className="empty">{err}</div>;
  if (!book) return <div className="empty">Kasa yükleniyor…</div>;

  const net = book.bets.reduce((t, x) => t + profit(x), 0);
  // Basılan tutar oyun girildiği anda kasadan düşer; tutarsa dönen tutar geri eklenir
  const open = book.bets.filter((x) => x.ok == null).reduce((t, x) => t + x.stake, 0);
  const cur = book.start + net - open;
  // Her oyundan sonraki kasa: oyunlar oynanış sırasıyla işlenir. Bekleyen oyunda "tutarsa" kasası gösterilir.
  const after = new Map<string, number>();
  {
    let run = book.start;
    const order = [...book.bets].sort((a, b) => (a.utcDate ?? a.date).localeCompare(b.utcDate ?? b.date));
    for (const x of order) {
      if (x.ok == null) {
        run -= x.stake;
        after.set(x.id, run + x.stake * x.odds);
      }
      else {
        run += profit(x);
        after.set(x.id, run);
      }
    }
  }

  return (
    <>
      <div className="simple-head">
        <h1>Kasa</h1>
        <button className="chip on" onClick={() => setAdding(!adding)}>{adding ? "Vazgeç" : "+ Oyun ekle"}</button>
      </div>

      <div className="kgrid k3">
        <div className="kbox2">
          <span className="kb-title">Başlangıç kasası</span>
          <span className="kb-count"><b>{tl(book.start)}</b></span>
        </div>
        <div className="kbox2">
          <span className="kb-title">Güncel kasa</span>
          <span className="kb-count"><b className={cur >= book.start ? "up" : "down"}>{tl(cur)}</b></span>
          {open > 0 && <span className="kb-note">{tl(open)} oyunda</span>}
        </div>
        <div className="kbox2">
          <span className="kb-title">Kâr / Zarar</span>
          <span className="kb-count"><b className={net >= 0 ? "up" : "down"}>{net >= 0 ? "+" : ""}{tl(net)}</b></span>
          <span className={`kb-pct ${net >= 0 ? "good" : "low"}`}>%{book.start ? Math.round((net / book.start) * 100) : 0}</span>
        </div>
      </div>

      {adding && (
        <div className="kform addform">
          <label>Maç
            <select value={sel} onChange={(e) => {
              setSel(e.target.value);
              const p = picks.find((x) => x.matchId === e.target.value);
              const o = p?.odds?.rec && !p.odds.est ? String(p.odds.rec) : "";
              setTip(p ? p.rec.id : "");
              setOdds(o);
              suggest(p, p ? p.rec.id : "", o);
            }}>
              <option value="">Bugünün önerilerinden seç…</option>
              {picks.map((p) => <option key={p.matchId} value={p.matchId}>{p.match.home} - {p.match.away} · {p.rec.label}</option>)}
            </select>
          </label>
          {sel && (() => {
            const p = picks.find((x) => x.matchId === sel);
            return p ? (
              <label>Tip
                <select value={tip} onChange={(e) => { setTip(e.target.value); setOdds(""); suggest(p, e.target.value, ""); }}>
                  {tips(p).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </label>
            ) : null;
          })()}
          <label>Oran<input inputMode="decimal" placeholder="1.31" value={odds} onChange={(e) => { setOdds(e.target.value); suggest(picks.find((x) => x.matchId === sel), tip, e.target.value); }} /></label>
          <label>Basılan (₺)<input inputMode="decimal" placeholder="500" value={stake} onChange={(e) => { setStake(e.target.value); setStakeTouched(true); }} /></label>
          <button className="chip on" onClick={add} disabled={!sel || !odds || !stake}>Kaydet</button>
        </div>
      )}

      <h2 className="list-h">Son oyunlar</h2>
      <div className="btable">
        {book.bets.length === 0 && <div className="muted-line">Henüz oyun yok.</div>}
        {book.bets.map((x) => (
          <div key={x.id} className="brow">
            <div className="b-match">
              <b>{x.home} - {x.away}</b>
              <small>{fmt(x.date)}{x.score ? ` · MS ${x.score}` : ""}</small>
            </div>
            <div className="b-cell"><small>Basılan</small>{tl(x.stake)}</div>
            <div className="b-cell"><small>Tip</small>{x.label}</div>
            <div className="b-cell"><small>Oran</small>{x.odds.toFixed(2)}</div>
            <div className="b-cell">
              <small>{x.ok == null ? "Tutarsa kasa" : "Yeni kasa"}</small>
              <b className={x.ok === true ? "up" : x.ok === false ? "down" : ""}>{tl(after.get(x.id) ?? 0)}</b>
            </div>
            <div className="b-res">
              {x.ok == null && <details className="b-more">
                <summary aria-label="Düzenle">⋯</summary>
                <div className="b-menu">
                  <button onClick={() => run({ action: "mark", id: x.id, ok: true })}>Tuttu</button>
                  <button onClick={() => run({ action: "mark", id: x.id, ok: false })}>Tutmadı</button>
                  <button onClick={() => run({ action: "mark", id: x.id, ok: null })}>Bekliyor</button>
                  <button onClick={() => window.confirm("Bu oyun silinsin mi?") && run({ action: "delete", id: x.id })}>Sil</button>
                </div>
              </details>}
              <span className={`kbadge ${x.ok === true ? "ok" : x.ok === false ? "no" : "wait"}`}>
                <i>{x.ok === true ? "✓" : x.ok === false ? "✕" : "•"}</i>
                {x.ok === true ? "Tuttu" : x.ok === false ? "Tutmadı" : "Bekliyor"}
              </span>
            </div>
          </div>
        ))}
      </div>
      {err && <p className="muted-line">{err}</p>}
      <p className="muted-line">Eğlence içindir, bahis tavsiyesi değildir.</p>
    </>
  );
}
