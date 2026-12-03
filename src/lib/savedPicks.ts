"use client";

import type { HighlightPick } from "./matches";
import { settledOutcome as ruleOutcome } from "./ruleOutcome";

// Ana sayfada görülen Top 10 öneriler bu tarayıcıda saklanır. Bir maçın veri kaynağı sonradan
// düşse bile (ör. API-Football askıya alınınca kupa maçları) öneri karnede kaybolmaz.

export interface SavedPick {
  matchId: string;
  home: string;
  away: string;
  label: string;
  market: string;
  confidence: number;
  utcDate: string;
  ok?: boolean;
  score?: string;
}

const KEY = "tahmin:oneriler:v1";

export function loadSaved(): Record<string, SavedPick[]> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
}

function store(all: Record<string, SavedPick[]>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* yoksay */
  }
}

/** Günün Top 10'unu kaydeder; daha önce kaydedilenler silinmez, sonuçları güncellenir */
export function savePicks(date: string, picks: HighlightPick[]) {
  const all = loadSaved();
  const list = all[date] ?? [];
  for (const p of picks) {
    const ok = ruleOutcome(p.rec.id, p.match);
    const score = p.match.status === "FINISHED" ? `${p.match.homeScore}-${p.match.awayScore}` : undefined;
    const i = list.findIndex((x) => x.matchId === p.matchId);
    if (i >= 0) {
      if (ok != null) list[i] = { ...list[i], ok, score };
      continue;
    }
    list.push({
      matchId: p.matchId,
      home: p.match.home,
      away: p.match.away,
      label: p.rec.label,
      market: p.rec.id,
      confidence: p.rec.confidence,
      utcDate: p.match.utcDate,
      ...(ok != null ? { ok, score } : {}),
    });
  }
  all[date] = list;
  store(all);
}

export function markSaved(date: string, matchId: string, ok: boolean | undefined) {
  const all = loadSaved();
  all[date] = (all[date] ?? []).map((x) => (x.matchId === matchId ? { ...x, ok } : x));
  store(all);
}
