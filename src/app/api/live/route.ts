import { NextResponse } from "next/server";
import { getLiveMatches, LEAGUE_GOALS, type LiveMatch } from "@/lib/providers/espn";
import { analyzeLive, type LiveAnalysis } from "@/lib/live";

export const dynamic = "force-dynamic";

export interface LiveRow {
  match: LiveMatch;
  analysis: LiveAnalysis;
}

export interface LiveResult {
  rows: LiveRow[];
  notes: string[];
  at: string;
}

export async function GET() {
  const { matches, errors } = await getLiveMatches();
  const rows: LiveRow[] = matches.map((m) => ({
    match: m,
    analysis: analyzeLive({ ...m, home: m.homeStats, away: m.awayStats, leagueGoals: LEAGUE_GOALS[m.leagueId] }),
  }));
  // Önce %75 üstü tahmini olanlar (en güvenliden), sonra diğerleri dakikaya göre
  rows.sort((a, b) => (b.analysis.picks[0]?.confidence ?? 0) - (a.analysis.picks[0]?.confidence ?? 0) || b.match.minute - a.match.minute);
  const notes = !matches.length && errors.length ? [`Canlı skor kaynağına ulaşılamadı (${errors[0]})`] : [];
  return NextResponse.json({ rows, notes, at: new Date().toISOString() } satisfies LiveResult);
}
