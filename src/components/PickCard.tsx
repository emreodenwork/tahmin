"use client";

import { useState } from "react";
import Link from "next/link";
import type { HighlightPick } from "@/lib/matches";
import { GOAL_RULES } from "@/lib/rules";
import { ruleOutcome } from "@/lib/ruleOutcome";

export default function PickCard({ p, rank, mode }: { p: HighlightPick; rank: number; mode: "goals" | "rules" }) {
  const [open, setOpen] = useState(false);
  const m = p.match;
  const time = new Date(m.utcDate).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  const n = p.home.played + p.away.played;
  const hits = mode === "goals" ? p.hits.filter((h) => GOAL_RULES.has(h.id)) : p.hits;
  const main = mode === "goals" ? p.goalIndex : hits[0]?.confidence ?? 0;
  const tone = main >= 80 ? "hot" : main >= 65 ? "warm" : "";

  return (
    <article className={`pcard ${tone}`}>
      <div className="pc-top">
        <span className="pc-rank">{rank}</span>
        <div className="pc-teams">
          <b>{m.home}</b>
          <b>{m.away}</b>
          <small>
            {m.status === "LIVE" ? <span className="live">● CANLI</span> : time} · {m.competition}
            {m.status === "FINISHED" && <> · MS <b>{m.homeScore}-{m.awayScore}</b></>}
          </small>
        </div>
        <div className="pc-score">
          <b>%{main}</b>
          <small>{mode === "goals" ? "Bol gol endeksi" : "Güven"}</small>
        </div>
      </div>

      <div className="pc-stats">
        <span><b>{p.avgGoals.toFixed(1)}</b> ort. gol</span>
        <span><b>{p.home.over25 + p.away.over25}/{n}</b> 2.5 üst</span>
        <span><b>{p.home.btts + p.away.btts}/{n}</b> KG var</span>
        <span><b>{p.home.over15 + p.away.over15}/{n}</b> 1.5 üst</span>
      </div>

      {hits.length > 0 && (
        <div className="pc-hits">
          {hits.map((h) => {
            const o = ruleOutcome(h.id, m);
            return (
              <div key={h.id} className="pc-hit">
                <div className="pc-hit-h">
                  <span className={`rchip best ${o === true ? "ok" : o === false ? "no" : ""}`}>{h.short}</span>
                  <b>{h.label}</b>
                  <span className="conf">%{h.confidence}</span>
                  {o != null && <span className={`hit-res ${o ? "ok" : "no"}`}>{o ? "✓ Tuttu" : "✗ Tutmadı"}</span>}
                </div>
                <ul>{h.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              </div>
            );
          })}
        </div>
      )}

      <button className="pc-more" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? "Son maçları gizle" : "Son 5 maçı göster"}
      </button>
      {open && (
        <div className="why-form">
          {[p.home, p.away].map((t) => (
            <div key={t.name}>
              <b>{t.name}</b> · {t.wins}G {t.draws}B {t.losses}M · gol {t.scored}-{t.conceded}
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
      )}
    </article>
  );
}
