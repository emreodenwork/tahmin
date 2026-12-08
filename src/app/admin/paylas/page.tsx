"use client";
// Twitter paylaşımı (sadece yönetici): günün tahminleri ve sonuç görseli + hazır tweet metni
import { useEffect, useState } from "react";

type Row = { time?: string; home: string; away: string; label: string; confidence: number; score?: string; ok?: boolean | null };
type Kind = "tahmin" | "sonuc" | "bulten" | "buzlu";

const istDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
const trDate = (d: string) => new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
const trDay = (d: string) => new Intl.DateTimeFormat("tr-TR", { weekday: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));

function tweet(kind: Kind, date: string, rows: Row[]) {
  if (!rows.length) return "";
  if (kind === "buzlu") {
    const best = Math.round(Math.max(...rows.map((r) => r.confidence)));
    return [
      `⚽ Bugünün maçları belli | ${trDate(date)} ${trDay(date)}`,
      ``,
      `${rows.length} maç seçtik, hepsi %75 üzeri güven. En yükseği %${best} 🔥`,
      `Maçlar görselde, tahminler buzlu 🧊`,
      ``,
      `🔒 Tahminleri görmek için üye ol: DM 📩`,
      `Gece karneyi paylaşacağız, tutan da tutmayan da.`,
      ``,
      `#maçtahmini #futbol`,
    ].join("\n");
  }
  if (kind === "bulten") {
    const top = [...rows].sort((a, b) => b.confidence - a.confidence)[0];
    return [
      `🌙 Akşam bültenimiz hazır | ${trDate(date)} ${trDay(date)}`,
      ``,
      `${rows.length} maç, hepsi %75 üzeri güven.`,
      `${rows.length - 1} tanesi görselde 👇`,
      ``,
      `🔒 Günün bankosu (%${Math.round(top.confidence)} güven) sadece üyelerimizde.`,
      `Tamamı için aylık üyelik: DM 📩`,
      ``,
      `#maçtahmini #futbol`,
    ].join("\n");
  }
  if (kind === "tahmin") {
    const top = [...rows].sort((a, b) => b.confidence - a.confidence)[0];
    return [
      `⚽ ${trDate(date)} ${trDay(date)} maç tahminlerimiz`,
      ``,
      `${rows.length} maç, hepsi %75 üzeri güven.`,
      `🔒 Günün bankosu: ${top.home} – ${top.away} ${top.label} (%${Math.round(top.confidence)})`,
      ``,
      `Gece karneyi paylaşacağız, tutan da tutmayan da. Sizce en sağlamı hangisi? 👇`,
      ``,
      `#maçtahmini #futbol`,
    ].join("\n");
  }
  const done = rows.filter((r) => r.ok != null);
  const hit = done.filter((r) => r.ok).length;
  const lines = rows.map((r) => `${r.ok === true ? "✅" : r.ok === false ? "❌" : "⏳"} ${r.home} – ${r.away} ${r.label}${r.score ? ` (${r.score})` : ""}`);
  const head = hit === rows.length ? `${trDay(date)} ${hit}/${done.length} 🔥 Hepsi tuttu.` : `${trDate(date)} karnesi: ${hit}/${done.length} ✅`;
  return [head, ``, ...lines.slice(0, 5), rows.length > 5 ? `…ve ${rows.length - 5} maç daha görselde.` : "", ``, `Tutan da tutmayan da karnede. #maçtahmini`]
    .filter((x, i, a) => !(x === "" && a[i - 1] === ""))
    .join("\n");
}

function Card({ kind, date }: { kind: Kind; date: string }) {
  const [v, setV] = useState(0);
  const [copied, setCopied] = useState(false);
  const q = `tur=${kind === "bulten" ? "tahmin&kilit=1" : kind === "buzlu" ? "tahmin&buz=1" : kind}&date=${date}`;
  const key = `${q}&v=${v}`;
  const [got, setGot] = useState<{ key: string; rows: Row[] } | null>(null);
  const rows = got?.key === key ? got.rows : null;
  useEffect(() => {
    let live = true;
    fetch(`/api/admin/paylas?${key}&json=1`)
      .then((r) => r.json())
      .then((j) => live && setGot({ key, rows: j.rows ?? [] }))
      .catch(() => live && setGot({ key, rows: [] }));
    return () => {
      live = false;
    };
  }, [key]);
  const text = rows ? tweet(kind, date, rows) : "";
  return (
    <div className="league" style={{ padding: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <b>{kind === "tahmin" ? "Günün maçları" : kind === "bulten" ? "Akşam bülteni (banko kilitli)" : kind === "buzlu" ? "Buzlu maçlar (tahminler üyelere)" : "Günün karnesi"}</b>
        <button className="chip" onClick={() => setV(v + 1)}>Yenile</button>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/admin/paylas?${q}&v=${v}`} alt="" style={{ width: "100%", borderRadius: 10, display: "block", background: "#0a0f0c", aspectRatio: "16 / 9" }} />
      <a className="chip" href={`/api/admin/paylas?${q}&indir=1`} style={{ display: "inline-block", margin: "10px 0" }}>Görseli indir</a>
      <textarea readOnly value={rows ? text || "Bu gün için %75 üstü tahmin yok." : "Hazırlanıyor…"} rows={10} style={{ width: "100%", font: "inherit", fontSize: 14, padding: 10, borderRadius: 10, border: "1px solid var(--line)", background: "var(--input)", color: "var(--ink)" }} />
      <button className="chip" disabled={!text} onClick={() => navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>
        {copied ? "Kopyalandı ✓" : "Metni kopyala"}
      </button>
    </div>
  );
}

export default function Paylas() {
  const [date, setDate] = useState(istDay);
  return (
    <div>
      <h1 style={{ margin: "20px 0 4px" }}>Paylaş</h1>
      <p style={{ color: "var(--muted)", margin: "0 0 14px" }}>Sabah tahmin görselini, gece sonuç görselini at. Metin hazır, istersen değiştir.</p>
      <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="chip" style={{ marginBottom: 14 }} />
      <div style={{ display: "grid", gap: 14 }}>
        <Card kind="tahmin" date={date} />
        <Card kind="buzlu" date={date} />
        <Card kind="bulten" date={date} />
        <Card kind="sonuc" date={date} />
      </div>
    </div>
  );
}
