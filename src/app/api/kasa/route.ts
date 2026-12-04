import { NextRequest, NextResponse } from "next/server";
import { loadBook, saveBook, settle, type Bet } from "@/lib/kasa";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET() {
  try {
    const b = await loadBook();
    if (await settle(b)) await saveBook(b);
    return NextResponse.json(b);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Hata" }, { status: 500 });
  }
}

type Body =
  | { action: "add"; bet: Omit<Bet, "id" | "ok" | "score"> }
  | { action: "mark"; id: string; ok: boolean | null }
  | { action: "delete"; id: string }
  | { action: "start"; start: number };

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Body;
    const b = await loadBook();
    if (body.action === "add") {
      const x = body.bet;
      if (!(x.odds > 1) || !(x.stake > 0) || !x.home || (!x.away && !x.legs?.length)) throw new Error("Eksik bilgi");
      b.bets.unshift({ ...x, id: `${Date.now()}` });
    } else if (body.action === "mark") {
      b.bets = b.bets.map((x) => (x.id === body.id ? { ...x, ok: body.ok ?? undefined } : x));
    } else if (body.action === "delete") {
      b.bets = b.bets.filter((x) => x.id !== body.id);
    } else if (body.action === "start") {
      if (!(body.start >= 0)) throw new Error("Geçersiz kasa");
      b.start = body.start;
    }
    await saveBook(b);
    return NextResponse.json(b);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Hata" }, { status: 400 });
  }
}
