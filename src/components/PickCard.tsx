"use client";

import { useState } from "react";
import Link from "next/link";
import type { HighlightPick } from "@/lib/matches";
import { settledOutcome as ruleOutcome } from "@/lib/ruleOutcome";
import { stakePlan } from "@/lib/matchesClient";

const tl = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 0 }) + " ₺";

function Verdict({ id, p }: { id: string; p: HighlightPick }) {
  const o = ruleOutcome(id, p.match);
  if (o == null && p.match.status === "LIVE") return <span className="hit-res wait">Oynanıyor</span>;
  if (o == null) return <span className="hit-res wait">Bekliyor</span>;
  return <span className={`hit-res ${o ? "ok" : "no"}`}>{o ? "✓ Tuttu" : "✗ Tutmadı"}</span>;
}

function OddsBadge({ odds, conf, bookmaker }: { odds: number; conf: number; bookmaker: string }) {
  // Oranın ima ettiği olasılık ve modelin güveniyle beklenen değer
  const implied = Math.round(100 / odds);
  const value = Math.round(((conf / 100) * odds - 1) * 100);
  return (
    <span className="odds" title={`${bookmaker} oranı. Oranın ima ettiği olasılık %${implied}, modelin güveni %${conf}.`}>
      Oran <b>{odds.toFixed(2)}</b>
      <span className={value > 0 ? "val pos" : "val neg"}>{value > 0 ? `Değer +%${value}` : `Değer %${value}`}</span>
    </span>
  );
}

export default function PickCard({ p, rank, featured, bank }: { p: HighlightPick; rank: number; featured?: boolean; bank?: number }) {
  const [open, setOpen] = useState(false);
  const m = p.match;
  const time = new Date(m.utcDate).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  const n = p.home.played + p.away.played;
  const conf = p.rec.confidence;
  const tone = conf >= 90 ? "hot" : conf >= 75 ? "warm" : "";
  // Ana öneri dışında %70 ve üstü güvenli diğer pazarlar
  const extra = p.hits;

  return (
    <article className={`pcard ${tone} ${featured ? "featured" : ""}`}>
      <div className="pc-top">
        <span className="pc-rank">{rank}</span>
        <div className="pc-teams">
          <div className="pc-title">
            <b>{m.home} - {m.away}</b>
            {featured && (
              <span className="sticker" title="Günün en yüksek güvenli 2 önerisinden biri">
                ★ Önerilen
              </span>
            )}
          </div>
          <small>
            {m.status === "LIVE" ? <span className="live">● CANLI</span> : time} · {m.competition}
            {m.status === "FINISHED" && <> · MS <b>{m.homeScore}-{m.awayScore}</b></>}
          </small>
        </div>
        <div className="pc-score">
          <b>%{conf}</b>
          <small>güven</small>
        </div>
      </div>

      <div className="pc-rec">
        <span className="rec-label">Öneri</span>
        <span className="rchip big">{p.rec.label}</span>
        <Verdict id={p.rec.id} p={p} />
        {p.odds?.rec ? (
          <OddsBadge odds={p.odds.rec} conf={conf} bookmaker={p.odds.bookmaker} />
        ) : p.odds?.line && p.odds.overLine ? (
          <span className="odds" title={`${p.odds.bookmaker} ana çizgisi`}>
            Piyasa {p.odds.line} Üst <b>{p.odds.overLine.toFixed(2)}</b>
          </span>
        ) : null}
      </div>
      {bank != null && m.status === "SCHEDULED" && (() => {
        const plan = stakePlan(conf, p.odds?.rec, bank);
        return plan ? (
          <div className={`pc-stake t${plan.pct}`}>
            <span className="rec-label">Önerilen basış</span>
            <b>{tl(plan.amount)}</b>
            <span className="tier">{plan.tier} · kasanın %{plan.pct}{plan.pct === 10 ? "'u" : "'i"}</span>
          </div>
        ) : null;
      })()}
      <ul className="pc-reasons">{p.rec.reasons.map((r) => <li key={r}>{r}</li>)}</ul>


      <div className="pc-stats">
        <span><b>{p.avgGoals.toFixed(1)}</b> ort. gol</span>
        <span><b>{p.home.over25 + p.away.over25}/{n}</b> 2.5 üst</span>
        <span><b>{p.home.btts + p.away.btts}/{n}</b> KG var</span>
        <span><b>{p.home.over15 + p.away.over15}/{n}</b> 1.5 üst</span>
      </div>

      {extra.length > 0 && (
        <div className="pc-extra">
          <span className="rec-label">Diğer sinyaller</span>
          {extra.map((h) => {
            const o = ruleOutcome(h.id, m);
            return (
              <span key={h.id} className="rchip" title={h.reasons.join("\n")}>
                {h.short} %{h.confidence}
                {o === true ? " ✓" : o === false ? " ✗" : ""}
              </span>
            );
          })}
        </div>
      )}

      <button className="pc-more" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? "Ayrıntıları gizle" : "Ayrıntılar ve son maçlar"}
      </button>
      {open && (
        <>
          {extra.length > 0 && (
            <div className="pc-hits">
              {extra.map((h) => (
                <div key={h.id} className="pc-hit">
                  <div className="pc-hit-h"><b>{h.label}</b> <span className="conf">%{h.confidence}</span></div>
                  <ul>{h.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                </div>
              ))}
            </div>
          )}
          <div className="why-form">
            {[p.home, p.away].map((t) => (
              <div key={t.name}>
                <b>{t.name}</b>
                {(t === p.home ? p.venueOnly.home : p.venueOnly.away) && (t === p.home ? " (iç saha)" : " (deplasman)")} · son{" "}
                {t.played}: {t.wins}G {t.draws}B {t.losses}M · gol {t.scored}-{t.conceded}
                <div className="mini">
                  {t.matches.map((x) => {
                    const total = (x.homeScore ?? 0) + (x.awayScore ?? 0);
                    return (
                      <span key={x.id} className={total > 2.5 ? "o25" : ""}>
                        {x.home} {x.homeScore}-{x.awayScore} {x.away}
                      </span>
                    );
                  })}
                </div>
              </div>
            ))}
            <Link className="why-link" href={`/mac/${encodeURIComponent(m.id)}`}>Maç detayı ›</Link>
          </div>
        </>
      )}
    </article>
  );
}
