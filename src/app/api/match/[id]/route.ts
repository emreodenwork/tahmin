import { NextRequest, NextResponse } from "next/server";
import { getMatchDetail } from "@/lib/matches";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const detail = await getMatchDetail(decodeURIComponent(id));
    if (!detail) return NextResponse.json({ error: "Maç bulunamadı" }, { status: 404 });
    return NextResponse.json(detail);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Hata" }, { status: 502 });
  }
}
