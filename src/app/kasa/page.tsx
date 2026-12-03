"use client";

import { useEffect, useMemo, useState } from "react";
import type { KarneResult } from "@/lib/backtest";
import type { Market } from "@/lib/model";
import { tz } from "@/lib/useDay";
import MyBets from "@/components/MyBets";

// Sanal kasa simülasyonu: gerçek para yok. 3 Aralık'tan beri Top 10 önerileri, her maçtan önceki
// veriyle hesaplanmış ve gerçek sonuçlarıyla oynanmış gibi kasa hareketi çıkarılır.

interface Settings {
  start: number;
  target: number;
  stakePct: number;
  perDay: number;
  minConf: number;
  odds: Partial<Record<Market, number>>;
}

const DEFAULTS: Settings = {
  start: 8031,
  target: 12000,
  stakePct: 5,
  perDay: 3,
  minConf: 70,
  // Ortalama piyasa oranı varsayımı (geçmiş maçların gerçek oranları ücretsiz veride yok)
  odds: { over15: 1.3, over25: 1.85 },
};

// v2: 3 Aralık'ta sıfırlandı, 8.031 ₺ ile başladı
const KEY = "tahmin:kasa:v2";

function load(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    return s ? { ...DEFAULTS, ...s, odds: { ...DEFAULTS.odds, ...s.odds } } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

interface SimDay {
  date: string;
  balance: number;
  staked: number;
  bets: { text: string; ok: boolean; stake: number; odds: number }[];
}

function simulate(k: KarneResult, s: Settings, stakePct: number) {
  let bal = s.start;
  const days: SimDay[] = [];
  let bets = 0;
  let wins = 0;
  for (const d of k.picksByDay) {
    if (bal < 1) break;
    const picks = d.picks.filter((p) => p.confidence >= s.minConf).slice(0, s.perDay);
    // Günün başındaki kasaya göre bas; toplam basış kasayı aşamaz
    const stake = Math.min((bal * stakePct) / 100, bal / Math.max(1, picks.length));
    const day: SimDay = { date: d.date, balance: bal, staked: 0, bets: [] };
    let delta = 0;
    for (const p of picks) {
      const odds = s.odds[p.market] ?? 1.5;
      delta += p.ok ? stake * (odds - 1) : -stake;
      day.staked += stake;
      day.bets.push({ text: p.text, ok: p.ok, stake, odds });
      bets++;
      if (p.ok) wins++;
    }
    bal = Math.max(0, bal + delta);
    day.balance = bal;
    days.push(day);
  }
  return { days, final: bal, bets, wins, bust: bal < 1 };
}

const tl = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 0 }) + " ₺";
const fmt = (d: string) => new Date(d + "T12:00:00").toLocaleDateString("tr-TR", { day: "numeric", month: "short" });

function Chart({ series, start, target }: { series: { name: string; cls: string; pts: number[] }[]; start: number; target: number }) {
  const W = 640, H = 220, P = 28;
  const n = Math.max(...series.map((s) => s.pts.length), 2);
  const max = Math.max(target, start, ...series.flatMap((s) => s.pts)) * 1.05;
  const x = (i: number) => P + (i * (W - 2 * P)) / (n - 1);
  const y = (v: number) => H - P - (v / max) * (H - 2 * P);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="kchart" role="img" aria-label="Kasa grafiği">
      <line x1={P} x2={W - P} y1={y(target)} y2={y(target)} className="ct" />
      <text x={W - P} y={y(target) - 4} textAnchor="end" className="cl">Hedef {tl(target)}</text>
      <line x1={P} x2={W - P} y1={y(start)} y2={y(start)} className="cs" />
      <text x={P} y={y(start) - 4} className="cl">Başlangıç</text>
      <line x1={P} x2={W - P} y1={y(0)} y2={y(0)} className="cs" />
      {series.map((s) => (
        <polyline key={s.name} className={s.cls} fill="none" points={[start, ...s.pts].map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
      ))}
    </svg>
  );
}

export default function Kasa() {
  const [k, setK] = useState<KarneResult | null>(null);
  const [s, setS] = useState<Settings>(DEFAULTS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setS(load());
    setReady(true);
    fetch(`/api/karne?tz=${encodeURIComponent(tz)}`).then((r) => r.json()).then(setK).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      /* yoksay */
    }
  }, [s, ready]);

  const mine = useMemo(() => (k ? simulate(k, s, s.stakePct) : null), [k, s]);
  const p25 = useMemo(() => (k ? simulate(k, s, 25) : null), [k, s]);

  const set = (patch: Partial<Settings>) => setS((o) => ({ ...o, ...patch }));
  const num = (v: string, d: number) => (isNaN(Number(v)) ? d : Number(v));

  return (
    <>
      <div className="hero">
        <h1>Kasa</h1>
        <p>
          Üstte oynadığın maçları kaydedip kasanı takip edebilirsin. Alttaki simülasyon 3 Aralık’tan itibaren,
          gerçek para olmadan, algoritmanın Top önerilerine her gün kasanın belli bir
          yüzdesiyle basılsaydı kasa nereye giderdi, gerçek maç sonuçlarıyla gösterir.
        </p>
      </div>

      <MyBets />

      <section className="league">
        <h2><span>Simülasyon ayarları</span></h2>
        <div className="kform">
          <label>Başlangıç kasası (₺)<input type="number" value={s.start} onChange={(e) => set({ start: num(e.target.value, 8031) })} /></label>
          <label>Hedef (₺)<input type="number" value={s.target} onChange={(e) => set({ target: num(e.target.value, 12000) })} /></label>
          <label>Maç başı basış (kasanın %)<input type="number" min={1} max={100} value={s.stakePct} onChange={(e) => set({ stakePct: num(e.target.value, 5) })} /></label>
          <label>Günde kaç maç<input type="number" min={1} max={10} value={s.perDay} onChange={(e) => set({ perDay: num(e.target.value, 3) })} /></label>
          <label>En az güven (%)<input type="number" min={0} max={100} value={s.minConf} onChange={(e) => set({ minConf: num(e.target.value, 70) })} /></label>
          <label>1.5 Üst ortalama oran<input type="number" step="0.01" value={s.odds.over15} onChange={(e) => set({ odds: { ...s.odds, over15: num(e.target.value, 1.3) } })} /></label>
          <label>2.5 Üst ortalama oran<input type="number" step="0.01" value={s.odds.over25} onChange={(e) => set({ odds: { ...s.odds, over25: num(e.target.value, 1.85) } })} /></label>
          <button className="chip" onClick={() => setS(DEFAULTS)}>Varsayılana dön</button>
        </div>
        <p className="disclaimer">
          Geçmiş maçların gerçek oranları ücretsiz veride yok; simülasyon yukarıdaki ortalama oranları kullanır.
        </p>
      </section>

      {!k || !mine || !p25 ? (
        <div className="empty">Hesaplanıyor…</div>
      ) : (
        <>
          <div className="tiles">
            <div className="tile"><small>Senin ayarınla (%{s.stakePct})</small><b className={mine.final >= s.start ? "up" : "down"}>{tl(mine.final)}</b><small>{mine.bust ? "Kasa bitti" : mine.final >= s.target ? "Hedefe ulaştı 🎯" : `Hedefe ${tl(Math.max(0, s.target - mine.final))} kaldı`}</small></div>
            <div className="tile"><small>%25 basışla</small><b className={p25.final >= s.start ? "up" : "down"}>{tl(p25.final)}</b><small>{p25.bust ? "Kasa bitti" : p25.final >= s.target ? "Hedefe ulaştı 🎯" : "Hedefin altında"}</small></div>
            <div className="tile"><small>Basılan maç</small><b>{mine.bets}</b><small>{mine.wins} tuttu (%{mine.bets ? Math.round((mine.wins / mine.bets) * 100) : 0})</small></div>
            <div className="tile"><small>Gün</small><b>{mine.days.length}</b><small>{fmt(k.from)} – {fmt(k.to)}</small></div>
          </div>

          <section className="league">
            <h2><span>Kasa hareketi</span></h2>
            <div className="kbox">
              <Chart
                start={s.start}
                target={s.target}
                series={[
                  { name: "mine", cls: "c1", pts: mine.days.map((d) => d.balance) },
                  { name: "p25", cls: "c2", pts: p25.days.map((d) => d.balance) },
                ]}
              />
              <div className="legend"><span className="l1">Senin ayarın (%{s.stakePct})</span><span className="l2">%25 basış</span><span className="l3">Hedef</span></div>
              <p className="disclaimer">
                Yüksek basış yüzdesinde birkaç kötü gün kasayı hızla eritir; düşük yüzde daha yavaş ama daha
                dengeli ilerler. Geçmiş sonuçlar geleceği garanti etmez.
              </p>
            </div>
          </section>

          <section className="league">
            <h2><span>Gün gün (senin ayarın)</span></h2>
            <div className="kbox">
              {[...mine.days].reverse().map((d) => (
                <details key={d.date} className="kday">
                  <summary>
                    <span>{fmt(d.date)}</span>
                    <span>{d.bets.length} maç · {d.bets.filter((b) => b.ok).length} tuttu</span>
                    <b>{tl(d.balance)}</b>
                  </summary>
                  {d.bets.map((b, i) => (
                    <div key={i} className="kbet">
                      <span className={`hit-res ${b.ok ? "ok" : "no"}`}>{b.ok ? "✓" : "✗"}</span> {b.text} · {tl(b.stake)} @ {b.odds.toFixed(2)}
                    </div>
                  ))}
                </details>
              ))}
            </div>
          </section>
        </>
      )}
    </>
  );
}
