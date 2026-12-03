"use client";

import { useEffect, useMemo, useState } from "react";
import type { Match } from "@/lib/types";
import { addDays, localDay } from "@/lib/dates";
import { syncResults, usePredictions } from "@/lib/predictions";
import MatchRow from "@/components/MatchRow";

interface ApiResult {
  matches: Match[];
  sources: string[];
  errors: string[];
  demo: boolean;
}

const COUNTRY_TR: Record<string, string> = {
  Turkey: "Türkiye", "Türkiye": "Türkiye", England: "İngiltere", Spain: "İspanya", Italy: "İtalya",
  Germany: "Almanya", France: "Fransa", Netherlands: "Hollanda", Portugal: "Portekiz", Brazil: "Brezilya",
  Europe: "Avrupa", World: "Dünya", Scotland: "İskoçya", Belgium: "Belçika", Greece: "Yunanistan",
};

const tz = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "Europe/Istanbul";

function today() {
  return localDay(new Date(), tz);
}

export default function Home() {
  const [date, setDate] = useState<string>("");
  const [data, setData] = useState<ApiResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");
  const [onlyMine, setOnlyMine] = useState(false);
  const preds = usePredictions();

  // Bugünün tarihi tarayıcı saat dilimine bağlı, sunucuda bilinemez; hidrasyondan sonra ayarlanır
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setDate(today()), []);

  useEffect(() => {
    if (!date) return;
    let cancelled = false;
    const load = async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetch(`/api/matches?date=${date}&tz=${encodeURIComponent(tz)}`);
        const json: ApiResult = await res.json();
        if (cancelled) return;
        setData(json);
        syncResults(json.matches);
        return json.matches.some((m) => m.status === "LIVE");
      } catch {
        if (!cancelled) setData({ matches: [], sources: [], errors: ["Maçlar yüklenemedi"], demo: false });
      } finally {
        if (!cancelled) setLoading(false);
      }
      return false;
    };
    // Canlı maç varsa 30 sn'de bir, yoksa 2 dk'da bir yenile
    let t: ReturnType<typeof setTimeout>;
    const loop = async (silent: boolean) => {
      const live = await load(silent);
      if (!cancelled) t = setTimeout(() => loop(true), live ? 30_000 : 120_000);
    };
    loop(false);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [date]);

  const groups = useMemo(() => {
    const term = q.trim().toLocaleLowerCase("tr");
    const list = (data?.matches ?? []).filter((m) => {
      if (onlyMine && !preds[m.id]) return false;
      if (!term) return true;
      return [m.home, m.away, m.competition, m.country ?? ""].some((s) =>
        s.toLocaleLowerCase("tr").includes(term),
      );
    });
    const map = new Map<string, Match[]>();
    for (const m of list) {
      const c = m.country ? COUNTRY_TR[m.country] ?? m.country : "";
      const k = c && !m.competition.includes(m.country!) ? `${c} · ${m.competition}` : m.competition;
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(m);
    }
    // Türkiye ligleri en üstte
    return [...map.entries()].sort(([a], [b]) => {
      const ta = /türkiye|süper lig/i.test(a) ? 0 : 1;
      const tb = /türkiye|süper lig/i.test(b) ? 0 : 1;
      return ta - tb || a.localeCompare(b, "tr");
    });
  }, [data, q, onlyMine, preds]);

  const t0 = date ? today() : "";
  const dayLabel = date
    ? new Date(date + "T12:00:00").toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" })
    : "";

  return (
    <>
      <div className="daybar">
        <button className="arrow" aria-label="Önceki gün" onClick={() => setDate(addDays(date, -1))}>‹</button>
        <div className="chips">
          {[
            ["Dün", addDays(t0, -1)],
            ["Bugün", t0],
            ["Yarın", addDays(t0, 1)],
          ].map(([label, d]) => (
            <button key={label} className={`chip ${date === d ? "on" : ""}`} onClick={() => setDate(d)}>
              {label}
            </button>
          ))}
        </div>
        <button className="arrow" aria-label="Sonraki gün" onClick={() => setDate(addDays(date, 1))}>›</button>
        <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </div>
      <div className="daytitle">{dayLabel}</div>

      <div className="tools">
        <input type="search" placeholder="Takım veya lig ara" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="toggle">
          <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
          Sadece tahminlerim
        </label>
      </div>

      {data?.demo && (
        <div className="note">
          Şu an örnek veri gösteriliyor. Gerçek maçlar için <code>.env.local</code> dosyasına API anahtarı ekle
          (README&apos;de anlatıldı).
        </div>
      )}
      {data?.errors.map((e) => (
        <div key={e} className="note err">{e}</div>
      ))}

      {loading && !data ? (
        <div className="empty">Yükleniyor…</div>
      ) : groups.length === 0 ? (
        <div className="empty">{loading ? "Yükleniyor…" : "Bu gün için maç yok."}</div>
      ) : (
        groups.map(([name, ms]) => (
          <section key={name} className="league">
            <h2>
              <span>{name}</span>
              <span>{ms.length}</span>
            </h2>
            {ms.map((m) => (
              <MatchRow key={m.id} m={m} pred={preds[m.id]} />
            ))}
          </section>
        ))
      )}
    </>
  );
}
