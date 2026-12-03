import type { Match, MatchStatus, Provider } from "../types";

// Anahtar girilmemişse kullanılan örnek veri. Maç saatleri ve skorlar tarihe göre
// sabit üretilir, böylece tahmin → kilit → puanlama akışı denenebilir.

const LEAGUES: { name: string; country: string; teams: string[] }[] = [
  { name: "Süper Lig", country: "Turkey", teams: ["Galatasaray", "Fenerbahçe", "Beşiktaş", "Trabzonspor", "Başakşehir", "Samsunspor", "Göztepe", "Kocaelispor"] },
  { name: "Premier League", country: "England", teams: ["Arsenal", "Liverpool", "Man City", "Chelsea", "Tottenham", "Newcastle"] },
  { name: "LaLiga", country: "Spain", teams: ["Real Madrid", "Barcelona", "Atlético", "Sevilla", "Villarreal", "Betis"] },
  { name: "Serie A", country: "Italy", teams: ["Inter", "Milan", "Juventus", "Napoli"] },
];

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}

function pastMatch(r: () => number, home: string, away: string, competition: string, daysAgo: number, from: string): Match {
  const d = new Date(Date.parse(from) - daysAgo * 86_400_000);
  d.setUTCHours(17, 0, 0, 0);
  return {
    id: `demo-past:${home}:${away}:${daysAgo}`,
    source: "Demo",
    competition,
    utcDate: d.toISOString(),
    status: "FINISHED",
    home,
    away,
    homeScore: Math.floor(r() * 4),
    awayScore: Math.floor(r() * 3),
  };
}

function lastTen(team: string, league: (typeof LEAGUES)[number], from: string): Match[] {
  const r = rng(hash(team + from.slice(0, 10)));
  const others = league.teams.filter((t) => t !== team);
  return Array.from({ length: 10 }, (_, i) => {
    const opp = others[Math.floor(r() * others.length)];
    const home = r() < 0.5;
    return pastMatch(r, home ? team : opp, home ? opp : team, league.name, 4 + i * 7, from);
  });
}

export const demo: Provider = {
  name: "Demo",
  enabled: () => true,
  async getMatches(date) {
    const seed = Number(date.replaceAll("-", ""));
    const r = rng(seed);
    const now = Date.now();
    const out: Match[] = [];
    LEAGUES.forEach((lg, li) => {
      if (r() < 0.25) return; // bazı günler bazı liglerde maç yok
      const teams = [...lg.teams].sort(() => r() - 0.5);
      for (let i = 0; i + 1 < teams.length; i += 2) {
        // Türkiye saatiyle 14:00–22:00 arası (UTC 11–19)
        const hour = 11 + Math.floor(r() * 9);
        const minute = r() < 0.5 ? 0 : 30;
        const utcDate = `${date}T${String(hour).padStart(2, "0")}:${minute === 0 ? "00" : "30"}:00.000Z`;
        const t = Date.parse(utcDate);
        const hs = Math.floor(r() * 4);
        const as = Math.floor(r() * 3);
        let status: MatchStatus = "SCHEDULED";
        if (now > t + 115 * 60_000) status = "FINISHED";
        else if (now >= t) status = "LIVE";
        const played = status === "SCHEDULED" ? null : status === "LIVE" ? Math.floor(r() * 2) : null;
        out.push({
          id: `demo:${date}:${li}:${i}`,
          source: "Demo",
          competition: lg.name,
          country: lg.country,
          utcDate,
          status,
          home: teams[i],
          away: teams[i + 1],
          homeScore: status === "FINISHED" ? hs : played,
          awayScore: status === "FINISHED" ? as : status === "LIVE" ? 0 : null,
        });
      }
    });
    return out;
  },
  async getRecentPool(_date, today) {
    const pool: Match[] = [];
    for (const m of today) {
      const league = LEAGUES.find((l) => l.name === m.competition);
      if (!league) continue;
      // Her takımın kendi geçmişi; başka takımın geçmişinde rakip olarak geçtiği maçları
      // karıştırmamak için kimliğe takım adını ekliyoruz.
      for (const team of [m.home, m.away]) {
        for (const x of lastTen(team, league, m.utcDate)) pool.push({ ...x, id: `${x.id}:${team}`, homeId: team === x.home ? team : `~${x.home}`, awayId: team === x.away ? team : `~${x.away}` });
      }
    }
    return { pool, notes: [] };
  },
  async getDetail(nativeId) {
    // nativeId: "YYYY-MM-DD:lig:sıra"
    const [date] = nativeId.split(":");
    const match = (await demo.getMatches(date, "UTC")).find((m) => m.id === `demo:${nativeId}`);
    if (!match) throw new Error("Maç bulunamadı");
    const league = LEAGUES.find((l) => l.name === match.competition)!;
    const r = rng(hash([match.home, match.away].sort().join("|")));
    const h2h = Array.from({ length: 8 }, (_, i) => {
      const flip = i % 2 === 1;
      return pastMatch(r, flip ? match.away : match.home, flip ? match.home : match.away, league.name, 60 + i * 180, match.utcDate);
    });
    return {
      match,
      h2h,
      homeLast: lastTen(match.home, league, match.utcDate),
      awayLast: lastTen(match.away, league, match.utcDate),
      notes: [],
    };
  },
};
