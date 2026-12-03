"use client";

import { useEffect, useState } from "react";
import type { HighlightsResult, HighlightPick } from "@/lib/matches";
import type { MatchDetail } from "@/lib/types";
import { ruleOutcome } from "@/lib/ruleOutcome";
import { tz, today } from "@/lib/useDay";

// Kendi oynadığın maçları kaydettiğin kasa defteri. Sadece bu tarayıcıda saklanır.
// Maç bitince sonuç otomatik okunur; istersen elle de işaretleyebilirsin.

interface Bet {
  id: string;
  matchId: string;
  date: string;
  utcDate: string;
  home: string;
  away: string;
  market: string;
  label: string;
  odds: number;
  stake: number;
  /** true tuttu, false tutmadı, undefined bekliyor */
  ok?: boolean;
  score?: string;
}

interface Book {
  start: number;
  bets: Bet[];
}

const KEY = "tahmin:defter:v1";
const EMPTY: Book = { start: 8031, bets: [] };

const tl = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + " ₺";

function loadBook(): Book {
  try {
    return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) || "null") };
  } catch {
    return EMPTY;
  }
}

export function profit(b: Bet) {
  return b.ok === true ? b.stake * (b.odds - 1) : b.ok === false ? -b.stake : 0;
}

export default function MyBets() {
  const [book, setBook] = useState<Book>(EMPTY);
  const [ready, setReady] = useState(false);
  const [picks, setPicks] = useState<HighlightPick[]>([]);
  const [sel, setSel] = useState("");
  const [odds, setOdds] = useState("");
  const [stake, setStake] = useState("");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBook(loadBook());
    setReady(true);
    fetch(`/api/highlights?date=${today()}&tz=${encodeURIComponent(tz)}`)
      .then((r) => r.json())
      .then((j: HighlightsResult) => setPicks(j.picks.filter((p) => p.match.status !== "FINISHED")))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(book));
    } catch {
      /* yoksay */
    }
  }, [book, ready]);

  // Başlamış ve sonucu bekleyen maçları dakikada bir kontrol et. "Üst" pazarları gol sayısına
  // ulaşınca maç bitmeden kesinleşir; diğerleri maç bitince işlenir.
  const [live, setLive] = useState<Record<string, string>>({});
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const due = book.bets.filter((b) => b.ok === undefined && Date.now() >= Date.parse(b.utcDate));
    due.forEach((b) =>
      fetch(`/api/match/${encodeURIComponent(b.matchId)}?t=${tick}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: MatchDetail | null) => {
          if (!d) return;
          const m = d.match;
          const score = m.homeScore != null && m.awayScore != null ? `${m.homeScore}-${m.awayScore}` : undefined;
          if (score) setLive((o) => ({ ...o, [b.id]: m.status === "FINISHED" ? `MS ${score}` : `Canlı ${score}` }));
          let ok = ruleOutcome(b.market, m);
          if (ok == null && m.status === "LIVE" && score) {
            const t = (m.homeScore ?? 0) + (m.awayScore ?? 0);
            if ((b.market === "over15" && t >= 2) || (b.market === "over25" && t >= 3)) ok = true;
          }
          if (ok == null) return;
          setBook((o) => ({ ...o, bets: o.bets.map((x) => (x.id === b.id ? { ...x, ok, score } : x)) }));
          if (ok && typeof Notification !== "undefined" && Notification.permission === "granted") {
            try {
              new Notification("Kazandı! 🎉", { body: `${b.home} - ${b.away} ${b.label} tuttu (${score})` });
            } catch {
              /* bazı tarayıcılar desteklemez */
            }
          }
        })
        .catch(() => undefined),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, book.bets.length, tick]);

  const choose = (id: string) => {
    setSel(id);
    const p = picks.find((x) => x.matchId === id);
    setOdds(p?.odds?.rec ? String(p.odds.rec) : "");
  };

  const add = () => {
    const p = picks.find((x) => x.matchId === sel);
    const o = Number(odds.replace(",", "."));
    const s = Number(stake.replace(",", "."));
    if (!p || !(o > 1) || !(s > 0)) return;
    const bet: Bet = {
      id: `${p.matchId}:${p.rec.id}:${Date.now()}`,
      matchId: p.matchId,
      date: today(),
      utcDate: p.match.utcDate,
      home: p.match.home,
      away: p.match.away,
      market: p.rec.id,
      label: p.rec.label,
      odds: o,
      stake: s,
    };
    setBook((b) => ({ ...b, bets: [bet, ...b.bets] }));
    setSel("");
    setOdds("");
    setStake("");
  };

  const mark = (id: string, ok: boolean | undefined) =>
    setBook((b) => ({ ...b, bets: b.bets.map((x) => (x.id === id ? { ...x, ok } : x)) }));
  const remove = (id: string) => setBook((b) => ({ ...b, bets: b.bets.filter((x) => x.id !== id) }));

  const settled = book.bets.filter((b) => b.ok !== undefined);
  const open = book.bets.filter((b) => b.ok === undefined);
  const net = settled.reduce((t, b) => t + profit(b), 0);
  const balance = book.start + net;
  const inPlay = open.reduce((t, b) => t + b.stake, 0);
  const won = settled.filter((b) => b.ok).length;

  return (
    <section className="league kasa-top">
      <h2><span>Kasam (kendi oyunların)</span></h2>
      <div className="tiles">
        <div className="tile"><small>Kasa</small><b className={balance >= book.start ? "up" : "down"}>{tl(balance)}</b><small>Başlangıç {tl(book.start)}</small></div>
        <div className="tile"><small>Kâr / zarar</small><b className={net >= 0 ? "up" : "down"}>{net >= 0 ? "+" : ""}{tl(net)}</b><small>{settled.length ? `%${Math.round((net / book.start) * 100)}` : "henüz sonuç yok"}</small></div>
        <div className="tile"><small>Sonuçlanan</small><b>{won}/{settled.length}</b><small>tuttu</small></div>
        <div className="tile"><small>Bekleyen</small><b>{open.length}</b><small>{tl(inPlay)} açıkta</small></div>
      </div>

      {open.length > 0 && (
        <div className="pending">
          {ready && typeof Notification !== "undefined" && Notification.permission === "default" && (
            <button className="chip" onClick={() => Notification.requestPermission()}>
              🔔 Kazanınca bildirim gelsin
            </button>
          )}
          {open.map((b) => (
            <div key={b.id} className="pend">
              <small>{live[b.id] ? <b className="live">● {live[b.id]}</b> : "Bekleyen maç"} · {new Date(b.utcDate).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}</small>
              <b className="pend-teams">{b.home} - {b.away}</b>
              <div className="pend-row">
                <span className="rchip big">{b.label}</span>
                <span>{tl(b.stake)} @ <b>{b.odds.toFixed(2)}</b></span>
                <span className="pend-win">Tutarsa kasa <b>{tl(balance + b.stake * (b.odds - 1))}</b></span>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="kform">
        <label>Başlangıç kasası (₺)
          <input type="number" value={book.start} onChange={(e) => setBook((b) => ({ ...b, start: Number(e.target.value) || 0 }))} />
        </label>
        <label>Bugünün önerilerinden maç
          <select value={sel} onChange={(e) => choose(e.target.value)}>
            <option value="">Seç…</option>
            {picks.map((p) => (
              <option key={p.matchId} value={p.matchId}>
                {p.match.home} - {p.match.away} · {p.rec.label}
              </option>
            ))}
          </select>
        </label>
        <label>Oran<input inputMode="decimal" placeholder="1.31" value={odds} onChange={(e) => setOdds(e.target.value)} /></label>
        <label>Tutar (₺)<input inputMode="decimal" placeholder="500" value={stake} onChange={(e) => setStake(e.target.value)} /></label>
        <button className="chip on" onClick={add} disabled={!sel || !odds || !stake}>Kaydet</button>
      </div>

      <div className="kbox">
        {book.bets.length === 0 && <p className="disclaimer">Henüz kayıt yok. Oynadığın maçı yukarıdan seçip oran ve tutarı gir.</p>}
        {book.bets.map((b) => (
          <div key={b.id} className="kbet mybet">
            <span className={`hit-res ${b.ok === true ? "ok" : b.ok === false ? "no" : "wait"}`}>
              {b.ok === true ? "✓ Tuttu" : b.ok === false ? "✗ Tutmadı" : "Bekliyor"}
            </span>
            <span className="mb-txt">
              <b>{b.home} - {b.away}</b> · {b.label} · {tl(b.stake)} @ {b.odds.toFixed(2)}
              {b.score && <> · MS {b.score}</>}
            </span>
            <b className={profit(b) > 0 ? "up" : profit(b) < 0 ? "down" : ""}>
              {b.ok === undefined ? `+${tl(b.stake * (b.odds - 1))} olası` : `${profit(b) >= 0 ? "+" : ""}${tl(profit(b))}`}
            </b>
            <span className="mb-act">
              <button onClick={() => mark(b.id, true)} title="Tuttu olarak işaretle">✓</button>
              <button onClick={() => mark(b.id, false)} title="Tutmadı olarak işaretle">✗</button>
              <button onClick={() => mark(b.id, undefined)} title="Beklemeye al">↺</button>
              <button onClick={() => remove(b.id)} title="Sil">🗑</button>
            </span>
          </div>
        ))}
        {book.bets.length > 0 && (
          <button
            className="chip"
            onClick={() => window.confirm("Bütün kayıtlar silinsin mi?") && setBook((b) => ({ ...b, bets: [] }))}
          >
            Defteri sıfırla
          </button>
        )}
        <p className="disclaimer">
          Kayıtlar sadece bu tarayıcıda durur. Maç bitince sonuç otomatik işlenir. Algoritma eğlence içindir,
          bahis tavsiyesi değildir; kaybetmeyi göze alamayacağın tutarla oynama.
        </p>
      </div>
    </section>
  );
}
