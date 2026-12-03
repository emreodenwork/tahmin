/* eslint-disable @next/next/no-img-element -- dış kaynaklı küçük logolar */
"use client";

import { useState } from "react";
import Link from "next/link";
import type { Match } from "@/lib/types";
import { isLocked, removePrediction, savePrediction, type Prediction } from "@/lib/predictions";
import { judge, pointsFor } from "@/lib/scoring";
import type { RuleHit } from "@/lib/rules";
import { settledOutcome as ruleOutcome } from "@/lib/ruleOutcome";

function Team({ name, logo, side }: { name: string; logo?: string; side: "home" | "away" }) {
  return (
    <div className={`team ${side}`}>
      {side === "away" && logo && <img src={logo} alt="" loading="lazy" />}
      <span title={name}>{name}</span>
      {side === "home" && logo && <img src={logo} alt="" loading="lazy" />}
    </div>
  );
}

function clampGoal(v: string): string {
  const n = v.replace(/\D/g, "").slice(0, 2);
  return n;
}

export default function MatchRow({
  m,
  pred,
  link = true,
  hits,
  featured,
}: {
  m: Match;
  pred?: Prediction;
  link?: boolean;
  hits?: RuleHit[];
  featured?: boolean;
}) {
  const locked = isLocked(m);
  const [h, setH] = useState(pred ? String(pred.home) : "");
  const [a, setA] = useState(pred ? String(pred.away) : "");

  const time = new Date(m.utcDate).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });

  function commit(nh: string, na: string) {
    if (nh === "" && na === "") {
      removePrediction(m);
    } else if (nh !== "" && na !== "") {
      savePrediction(m, Number(nh), Number(na));
    }
  }

  let badge: React.ReactNode = link ? (
    <Link href={`/mac/${encodeURIComponent(m.id)}`} className="badge stat" title="İstatistikler">
      İstatistik ›
    </Link>
  ) : (
    <span className="badge" />
  );
  const hasScore = m.homeScore != null && m.awayScore != null;
  if (pred && m.status === "FINISHED" && hasScore) {
    const v = judge(pred.home, pred.away, m.homeScore!, m.awayScore!);
    const label = v === "exact" ? "Tam skor" : v === "outcome" ? "Sonuç" : "Olmadı";
    badge = (
      <span className={`badge ${v}`} title={label}>
        +{pointsFor(v)} {label === "Olmadı" ? "" : "puan"}
      </span>
    );
  } else if (pred && locked) {
    badge = <span className="badge wait">Bekliyor</span>;
  } else if (pred) {
    badge = <span className="badge saved">✓ Kayıtlı</span>;
  } else if (m.status === "POSTPONED") {
    badge = <span className="badge wait">Ertelendi</span>;
  }

  const row = (
    <div className={`match ${hits?.length ? "has-hits" : ""}`}>
      <div className="time">
        {m.status === "LIVE" ? <span className="live">● CANLI</span> : m.status === "FINISHED" ? "MS" : time}
      </div>
      {link ? (
        <Link href={`/mac/${encodeURIComponent(m.id)}`} className="tlink">
          <Team name={m.home} logo={m.homeLogo} side="home" />
        </Link>
      ) : (
        <Team name={m.home} logo={m.homeLogo} side="home" />
      )}
      <div className="center">
        {locked ? (
          <>
            <div className="score">{hasScore ? `${m.homeScore} - ${m.awayScore}` : "– : –"}</div>
            {pred && (
              <div className="mine">
                Tahminin: {pred.home}-{pred.away}
              </div>
            )}
          </>
        ) : (
          <div className="pick">
            <input
              inputMode="numeric"
              aria-label={`${m.home} gol`}
              value={h}
              placeholder="-"
              onChange={(e) => {
                const v = clampGoal(e.target.value);
                setH(v);
                commit(v, a);
              }}
            />
            <span>:</span>
            <input
              inputMode="numeric"
              aria-label={`${m.away} gol`}
              value={a}
              placeholder="-"
              onChange={(e) => {
                const v = clampGoal(e.target.value);
                setA(v);
                commit(h, v);
              }}
            />
          </div>
        )}
      </div>
      {link ? (
        <Link href={`/mac/${encodeURIComponent(m.id)}`} className="tlink">
          <Team name={m.away} logo={m.awayLogo} side="away" />
        </Link>
      ) : (
        <Team name={m.away} logo={m.awayLogo} side="away" />
      )}
      {badge}
    </div>
  );

  if (!hits?.length) return row;
  return (
    <div className="match-wrap">
      {row}
      <div className="hits">
        {hits.map((h, i) => {
          const o = ruleOutcome(h.id, m);
          const res = o === true ? " ✓" : o === false ? " ✗" : "";
          // İlk rozet algoritmanın ana önerisi: güvenle birlikte büyük gösterilir
          if (i === 0)
            return (
              <span key={h.id} className="mainrec" title={h.reasons.join("\n")}>
                {featured && <span className="sticker">★ Önerilen</span>}
                <span className="rec-label">Öneri</span>
                <span className={`rchip big ${o === true ? "ok" : o === false ? "no" : ""}`}>{h.short}{res}</span>
                <b>%{h.confidence}</b> <small>güven</small>
              </span>
            );
          return (
            <span key={h.id} className={`rchip ${o === true ? "ok" : o === false ? "no" : ""}`} title={h.reasons.join("\n")}>
              {h.short} %{h.confidence}
              {res}
            </span>
          );
        })}
      </div>
    </div>
  );
}
