// Nesine'nin herkese açık bülteninden NBA baremleri ve oranları. EMRE oyunları Nesine'den oynadığı için
// öneriler sadece orada gerçekten açılmış barem çizgilerinden seçilir. Kapatmak için NESINE_ENABLED=0.
import type { NbaGame } from "./espn";

const HOSTS = ["https://cdnbulten.nesine.com", "https://bulten.nesine.com"];
const NBA_LEAGUE = 138;

/** Nesine pazar kodları (NBA bülteninde doğrulandı): 142 maç sonucu (ev, dep), 144 handikap, 149 toplam sayı, 150/151 ev/deplasman takım sayısı */
export interface NesineLines {
  /** [ev, dep] maç sonucu oranı */
  ms?: [number, number];
  /** Ev sahibine eklenen çizgi → [ev oranı, dep oranı] (ör. −10.5: ev 10.5'tan fazla farkla kazanırsa ev tutar) */
  hcp: { line: number; home: number; away: number }[];
  /** Toplam sayı çizgisi → alt/üst oranı */
  tot: { line: number; under: number; over: number }[];
  homeTot: { line: number; under: number; over: number }[];
  awayTot: { line: number; under: number; over: number }[];
}

interface Oc { N: number; O: number }
interface Mk { MTID: number; SOV: number; OCA: Oc[]; MS?: number }
interface Ev { HN: string; AN: string; GT?: number; LC?: number; ESD: number; MA?: Mk[] }

export const nesineEnabled = () => process.env.NESINE_ENABLED !== "0";

const norm = (s: string) => s.toLowerCase().replace(/los angeles/g, "la").trim();
const same = (nes: string, full: string) => norm(full).startsWith(norm(nes));

async function bulletin(): Promise<Ev[]> {
  let err: unknown;
  for (const h of HOSTS) {
    try {
      const res = await fetch(`${h}/api/bulten/getprebultenfull`, {
        headers: { "User-Agent": "Mozilla/5.0", Referer: "https://www.nesine.com/" },
        next: { revalidate: 120 },
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`Nesine ${res.status}`);
      const j = (await res.json()) as { sg?: { EA?: Ev[] } };
      return (j.sg?.EA ?? []).filter((e) => e.GT === 2 && e.LC === NBA_LEAGUE);
    } catch (e) {
      err = e;
    }
  }
  throw err instanceof Error ? err : new Error("Nesine bülteni alınamadı");
}

const two = (m: Mk) => (m.OCA.length === 2 && m.OCA.every((o) => o.O >= 1) ? m.OCA : null);

function lines(e: Ev): NesineLines {
  const out: NesineLines = { hcp: [], tot: [], homeTot: [], awayTot: [] };
  for (const m of e.MA ?? []) {
    const o = two(m);
    if (!o || m.MS === 0) continue;
    const [a, b] = [o.find((x) => x.N === 1)!.O, o.find((x) => x.N === 2)!.O];
    if (m.MTID === 142 && !out.ms) out.ms = [a, b];
    else if (m.MTID === 144) out.hcp.push({ line: m.SOV, home: a, away: b });
    else if (m.MTID === 149) out.tot.push({ line: m.SOV, under: a, over: b });
    else if (m.MTID === 150) out.homeTot.push({ line: m.SOV, under: a, over: b });
    else if (m.MTID === 151) out.awayTot.push({ line: m.SOV, under: a, over: b });
  }
  return out;
}

/** Maç kimliği → Nesine çizgileri (başlama saati ±2 saat ve takım adı eşleşen maç) */
export async function getNesineLines(games: NbaGame[]): Promise<Map<string, NesineLines>> {
  const evs = await bulletin();
  const out = new Map<string, NesineLines>();
  for (const g of games) {
    const t = Date.parse(g.utcDate);
    const e = evs.find((x) => Math.abs(x.ESD - t) < 2 * 3600_000 && same(x.HN, g.homeFull) && same(x.AN, g.awayFull));
    if (e) out.set(g.id, lines(e));
  }
  return out;
}
