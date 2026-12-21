"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { NbaDayResult, NbaRow } from "@/lib/nba/service";
import { addDays, localDay } from "@/lib/dates";
import { tz } from "@/lib/useDay";

// NBA günü yerel saatle 10:00'da başlar (maçlar Türkiye'de gece oynanır), ertesi gün 10:00'a kadar sürür
const nbaToday = () => localDay(new Date(Date.now() - 10 * 3600_000), tz);

const mTr = { ms: "Maç sonucu", hcp: "Handikap", tot: "Toplam sayı" } as const;

function Verdict({ r }: { r: NbaRow }) {
  if (r.ok === true) return <span className="hit-res ok">✓ Tuttu</span>;
  if (r.ok === false) return <span className="hit-res no">✗ Tutmadı</span>;
  return <span className="hit-res wait">{r.status === "LIVE" ? "Oynanıyor" : "Bekliyor"}</span>;
}

function Card({ r, rank, featured }: { r: NbaRow; rank: number; featured: boolean }) {
  const time = new Date(r.utcDate).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  const tone = r.confidence >= 90 ? "hot" : "warm";
  return (
    <article className={`pcard ${tone} ${featured ? "featured" : ""}`}>
      <div className="pc-top">
        <span className="pc-rank">{rank}</span>
        <div className="pc-teams">
          <div className="pc-title">
            <b>{r.home} - {r.away}</b>
            {featured && <span className="sticker">★ Önerilen</span>}
          </div>
          <small>
            {r.status === "LIVE" ? <span className="live">● CANLI {r.clock}</span> : time} · NBA
            {r.status !== "SCHEDULED" && r.homeScore != null && <> · <b>{r.homeScore}-{r.awayScore}</b></>}
          </small>
        </div>
        <div className="pc-score">
          <b>%{r.confidence}</b>
          <small>güven</small>
        </div>
      </div>
      <div className="pc-rec">
        <span className="rec-label">{mTr[r.market]}</span>
        <span className="rchip big">{r.label}</span>
        {r.odds != null && <span className="rchip ok">Nesine {r.odds.toFixed(2)}</span>}
        <Verdict r={r} />
      </div>
      {r.signals && r.signals.length > 0 && (
        <div className="pc-extra">
          <span className="rec-label">Diğer sinyaller</span>
          {r.signals.map((s) => (
            <span key={s.label} className="rchip">
              {s.label} %{s.confidence}{s.odds != null ? ` · ${s.odds.toFixed(2)}` : ""}
              {s.ok === true ? " ✓" : s.ok === false ? " ✗" : ""}
            </span>
          ))}
        </div>
      )}
    </article>
  );
}

export default function Nba() {
  const [date, setDate] = useState("");
  const [data, setData] = useState<NbaDayResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setDate(nbaToday()), []);

  const anyLive = !!data?.rows.some((r) => r.status === "LIVE");
  useEffect(() => {
    if (!anyLive) return;
    const t = setInterval(() => setTick((x) => x + 1), 45_000);
    return () => clearInterval(t);
  }, [anyLive]);

  useEffect(() => {
    if (!date) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!tick) setLoading(true);
    fetch(`/api/nba?date=${date}&tz=${encodeURIComponent(tz)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j: NbaDayResult) => !cancelled && setData(j))
      .catch(() => !cancelled && setData({ date, games: 0, rows: [], notes: ["NBA önerileri yüklenemedi"] }))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [date, tick]);

  const t0 = date ? nbaToday() : "";
  const label = date ? new Date(date + "T12:00:00").toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" }) : "";
  const rows = data?.rows ?? [];
  const done = rows.filter((r) => r.ok != null);

  return (
    <>
      <div className="daybar">
        <button className="arrow" aria-label="Önceki gün" onClick={() => setDate(addDays(date, -1))}>‹</button>
        <div className="chips">
          {([["Dün", addDays(t0, -1)], ["Bugün", t0], ["Yarın", addDays(t0, 1)]] as const).map(([l, d]) => (
            <button key={l} className={`chip ${date === d ? "on" : ""}`} onClick={() => setDate(d)}>{l}</button>
          ))}
        </div>
        <button className="arrow" aria-label="Sonraki gün" onClick={() => setDate(addDays(date, 1))}>›</button>
      </div>
      <div className="daytitle">{label}</div>

      <div className="hero">
        <h1>NBA günün önerileri</h1>
        <p>
          Son 45 günün sonuçlarından her takımın hücum ve savunma gücünü rakibe göre düzeltip hesaplar, iç saha
          ve arka arkaya maç yorgunluğunu katar. Öneriler sadece Nesine'de açılmış gerçek baremlerden seçilir:
          maç sonucu, handikap, toplam sayı ve takım sayısı alt/üst. %65 altı gösterilmez. Maçlar Türkiye saatiyle gece oynanır.
        </p>
      </div>

      <div className="tabs">
        <span className="scan">
          {data ? <>{data.games} maç tarandı.{done.length > 0 && <> Bitenlerde <b>{done.filter((r) => r.ok).length}/{done.length}</b> öneri tuttu.</>}</> : ""}
        </span>
        <Link className="chip" href="/nba/karne">NBA karnesi ›</Link>
      </div>
      {data?.notes.map((n) => <div key={n} className="note">{n}</div>)}

      {loading && !data ? (
        <div className="empty">NBA maçları taranıyor…</div>
      ) : rows.length === 0 ? (
        <div className="empty">{data && data.games > 0 ? "Bu gün %65 güvenin üstünde NBA önerisi yok." : "Bu gün NBA maçı yok."}</div>
      ) : (
        <div className={`plist ${loading ? "dim" : ""}`}>
          {rows.map((r, i) => <Card key={r.gameId} r={r} rank={i + 1} featured={i < 2} />)}
        </div>
      )}

      <p className="disclaimer center-t">
        Sakatlık ve kadro haberleri modele girmez; maç öncesi kontrol et. Eğlence için, bahis tavsiyesi değildir.
      </p>
    </>
  );
}
