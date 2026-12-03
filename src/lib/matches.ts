import type { Match, Provider } from "./types";
import { footballData } from "./providers/footballData";
import { apiFootball } from "./providers/apiFootball";
import { theSportsDb } from "./providers/theSportsDb";
import { demo } from "./providers/demo";

// Öncelik sırası: aynı maç birden çok kaynakta varsa ilk kaynaktaki kayıt kalır.
const PROVIDERS: Provider[] = [footballData, apiFootball, theSportsDb];

function norm(s: string) {
  return s
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\b(fc|cf|sk|as|ac|afc|jk|fk|sc|a\.s\.)\b/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function dedupeKey(m: Match) {
  // Takım adları kaynaktan kaynağa değişebildiği için ev sahibinin ilk 5 harfi + saat
  return `${norm(m.home).slice(0, 5)}|${norm(m.away).slice(0, 5)}|${m.utcDate.slice(0, 13)}`;
}

export interface MatchesResult {
  matches: Match[];
  sources: string[];
  errors: string[];
  demo: boolean;
}

export async function getMatches(date: string, tz: string): Promise<MatchesResult> {
  const active = process.env.DEMO === "1" ? [] : PROVIDERS.filter((p) => p.enabled());
  if (active.length === 0) {
    const matches = (await demo.getMatches(date, tz)).sort((a, b) => a.utcDate.localeCompare(b.utcDate));
    return { matches, sources: ["Demo"], errors: [], demo: true };
  }
  const settled = await Promise.allSettled(active.map((p) => p.getMatches(date, tz)));
  const seen = new Set<string>();
  const matches: Match[] = [];
  const errors: string[] = [];
  settled.forEach((s, i) => {
    if (s.status === "rejected") {
      errors.push(`${active[i].name}: ${s.reason instanceof Error ? s.reason.message : String(s.reason)}`);
      return;
    }
    for (const m of s.value) {
      const k = dedupeKey(m);
      if (seen.has(k)) continue;
      seen.add(k);
      matches.push(m);
    }
  });
  matches.sort((a, b) => a.utcDate.localeCompare(b.utcDate));
  return { matches, sources: active.map((p) => p.name), errors, demo: false };
}

const BY_PREFIX: Record<string, Provider> = {
  fd: footballData,
  af: apiFootball,
  tsdb: theSportsDb,
  demo,
};

export async function getMatchDetail(id: string) {
  const i = id.indexOf(":");
  const provider = BY_PREFIX[id.slice(0, i)];
  if (i < 0 || !provider?.getDetail) return null;
  if (provider !== demo && !provider.enabled()) return null;
  return provider.getDetail(id.slice(i + 1));
}
