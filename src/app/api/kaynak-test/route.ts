import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Geçici: ücretsiz alternatif kaynakların Vercel'den erişilebilir olup olmadığını dener */
export async function GET(req: NextRequest) {
  const d = req.nextUrl.searchParams.get("d") ?? "20261203";
  const out: Record<string, unknown> = {};
  for (const lg of ["ita.coppa_italia", "esp.copa_del_rey", "tur.cup", "eng.1", "tur.1", "uefa.europa"]) {
    try {
      const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${lg}/scoreboard?dates=${d}`, { cache: "no-store" });
      if (!r.ok) {
        out[lg] = `HTTP ${r.status}`;
        continue;
      }
      const j = await r.json();
      out[lg] = (j.events ?? []).slice(0, 1).map((e: { name: string; competitions: { status: { type: { name: string } }; competitors: { score: string }[]; odds?: unknown[] }[] }) => {
        const c = e.competitions[0];
        return { n: e.name, s: c.status.type.name, sc: c.competitors.map((x) => x.score).join("-"), odds: c.odds ? JSON.stringify(c.odds[0], (k, v) => (k === "link" || k === "links" || k === "href" ? undefined : v)).slice(0, 1500) : null };
      });
    } catch (e) {
      out[lg] = `ERR ${e instanceof Error ? e.message : e}`;
    }
  }
  return NextResponse.json(out);
}
