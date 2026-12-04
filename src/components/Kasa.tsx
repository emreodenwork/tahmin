"use client";

import { useEffect, useState } from "react";
import type { HighlightsResult, HighlightPick } from "@/lib/matches";
import type { Book, Bet, Leg as BetLeg } from "@/lib/kasa";

type Leg = BetLeg & { conf?: number };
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
  const [tip, setTip] = useState("");
  const [legOdds, setLegOdds] = useState("");
  const [legs, setLegs] = useState<Leg[]>([]);
  const [total, setTotal] = useState<string | null>(null);
  const [stake, setStake] = useState<string | null>(null);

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

  // Seçili maçı kupon satırına çevirir
  const current = (): Leg | null => {
    const p = picks.find((x) => x.matchId === sel);
    if (!p) return null;
    const t = tips(p).find((x) => x.id === tip) ?? tips(p)[0];
    const o = Number(legOdds.replace(",", "."));
    return { matchId: p.matchId, date: today(), utcDate: p.match.utcDate, home: p.match.home, away: p.match.away, market: t.id, label: t.label, conf: t.conf, ...(o > 1 ? { odds: o } : {}) };
  };
  const resetPick = () => {
    setSel("");
    setTip("");
    setLegOdds("");
  };
  const pushLeg = () => {
    const l = current();
    if (!l || legs.some((x) => x.matchId === l.matchId)) return;
    setLegs([...legs, l]);
    resetPick();
  };

  const all = [...legs, ...(sel ? [current()!].filter(Boolean) : [])];
  const autoTotal = all.length && all.every((l) => l.odds) ? Math.round(all.reduce((t, l) => t * l.odds!, 1) * 100) / 100 : null;
  const totalText = total ?? (autoTotal ? String(autoTotal) : "");
  const totalOdds = Number(totalText.replace(",", "."));
  // Kupon güveni: maçların güvenlerinin çarpımı. Önerilen basış buna ve toplam orana göre.
  const comboConf = all.length ? Math.round(all.reduce((t, l) => t * (l.conf ?? 0) / 100, 1) * 100) : 0;
  const plan = book && all.length ? stakePlan(comboConf, totalOdds > 1 ? totalOdds : undefined, currentBank(book)) : null;
  const stakeText = stake ?? (plan ? String(plan.amount) : "");

  const add = () => {
    const s = Number(stakeText.replace(",", "."));
    if (!all.length || !(totalOdds > 1) || !(s > 0)) return;
    const strip = ({ conf: _c, ...l }: Leg) => l; // eslint-disable-line @typescript-eslint/no-unused-vars
    const bet =
      all.length === 1
        ? { ...strip(all[0]), odds: totalOdds, stake: s }
        : {
            date: all[0].date,
            utcDate: all.map((l) => l.utcDate!).sort().at(-1),
            home: `${all.length} maçlı kupon`,
            away: "",
            market: "combo",
            label: "Kombine",
            odds: totalOdds,
            stake: s,
            legs: all.map(strip),
          };
    run({ action: "add", bet }).then(() => {
      setAdding(false);
      resetPick();
      setLegs([]);
      setTotal(null);
      setStake(null);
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
        <div className="kform addform coupon">
          <div className="cp-pick">
            <label>Maç
              <select value={sel} onChange={(e) => {
                const p = picks.find((x) => x.matchId === e.target.value);
                setSel(e.target.value);
                setTip(p ? p.rec.id : "");
                setLegOdds(p?.odds?.rec && !p.odds.est ? String(p.odds.rec) : "");
              }}>
                <option value="">Bugünün önerilerinden seç…</option>
                {picks.filter((p) => !legs.some((l) => l.matchId === p.matchId)).map((p) => (
                  <option key={p.matchId} value={p.matchId}>{p.match.home} - {p.match.away} · {p.rec.label}</option>
                ))}
              </select>
            </label>
            {sel && (() => {
              const p = picks.find((x) => x.matchId === sel);
              return p ? (
                <label>Tip
                  <select value={tip} onChange={(e) => { setTip(e.target.value); setLegOdds(""); }}>
                    {tips(p).map((t) => <option key={t.id} value={t.id}>{t.label} · %{t.conf}</option>)}
                  </select>
                </label>
              ) : null;
            })()}
            <label>Maç oranı<input inputMode="decimal" placeholder="1.30" value={legOdds} onChange={(e) => setLegOdds(e.target.value)} /></label>
            <button className="chip" onClick={pushLeg} disabled={!sel}>+ Kupona ekle</button>
          </div>

          {all.length > 0 && (
            <ul className="cp-legs">
              {all.map((l, i) => (
                <li key={l.matchId} className={i >= legs.length ? "draft" : ""}>
                  <span><b>{l.home} - {l.away}</b> · {l.label}</span>
                  <span className="cp-o">{l.odds ? l.odds.toFixed(2) : "–"}</span>
                  {i < legs.length ? (
                    <button aria-label="Çıkar" onClick={() => setLegs(legs.filter((x) => x.matchId !== l.matchId))}>✕</button>
                  ) : <span className="cp-draft">seçili</span>}
                </li>
              ))}
            </ul>
          )}

          <div className="cp-foot">
            <label>{all.length > 1 ? "Toplam oran" : "Oran"}<input inputMode="decimal" placeholder="1.31" value={totalText} onChange={(e) => setTotal(e.target.value)} /></label>
            <label>Basılan (₺)<input inputMode="decimal" placeholder="500" value={stakeText} onChange={(e) => setStake(e.target.value)} /></label>
            <button className="chip on" onClick={add} disabled={!all.length || !(totalOdds > 1) || !stakeText}>Kaydet</button>
          </div>
          {all.length > 1 && <p className="cp-note">{all.length} maçlı kupon · kupon güveni %{comboConf}{plan ? ` · ${plan.tier}` : " · %75 altında olduğu için önerilen basış yok"}. Hepsi tutarsa kupon tutar.</p>}
        </div>
      )}

      <h2 className="list-h">Son oyunlar</h2>
      <div className="btable">
        {book.bets.length === 0 && <div className="muted-line">Henüz oyun yok.</div>}
        {book.bets.map((x) => (
          <div key={x.id} className="brow">
            <div className="b-match">
              <b>{x.legs ? x.home : `${x.home} - ${x.away}`}</b>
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
            {x.legs && (
                <ul className="b-legs">
                  {x.legs.map((l) => (
                    <li key={l.matchId} className={l.ok === true ? "ok" : l.ok === false ? "no" : ""}>
                      <i>{l.ok === true ? "✓" : l.ok === false ? "✕" : "•"}</i>
                      {l.home} - {l.away} · {l.label}{l.odds ? ` @${l.odds.toFixed(2)}` : ""}{l.score ? ` (${l.score})` : ""}
                    </li>
                  ))}
                </ul>
              )}
          </div>
        ))}
      </div>
      {err && <p className="muted-line">{err}</p>}
      <p className="muted-line">Eğlence içindir, bahis tavsiyesi değildir.</p>
    </>
  );
}
