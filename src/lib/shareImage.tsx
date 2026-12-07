// Twitter için paylaşım görselleri: "Günün tahminleri" ve "Günün sonucu" (1080x1350)
import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export interface ShareRow {
  time?: string;
  home: string;
  away: string;
  competition: string;
  label: string;
  confidence: number;
  score?: string;
  /** true tuttu, false tutmadı, null/undefined bekliyor */
  ok?: boolean | null;
}

export type ShareKind = "tahmin" | "sonuc";

const W = 1080;
const H = 1350;
const C = {
  bg1: "#142219",
  bg2: "#0a0f0c",
  ink: "#eef3ef",
  muted: "#93a098",
  line: "rgba(255,255,255,0.08)",
  green: "#3bb86c",
  gold: "#e6ad35",
  red: "#e05a5a",
};

let assets: Promise<{ fonts: { name: string; data: Buffer; weight: 600 | 700 | 800; style: "normal" }[]; logo: string; bg: string }> | null = null;
function loadAssets() {
  assets ??= (async () => {
    const dir = join(process.cwd(), "src/assets");
    const [s, b, x, logo, bg] = await Promise.all([
      readFile(join(dir, "fonts/Inter-SemiBold.otf")),
      readFile(join(dir, "fonts/Inter-Bold.otf")),
      readFile(join(dir, "fonts/Inter-ExtraBold.otf")),
      readFile(join(process.cwd(), "public/logo.svg")),
      readFile(join(dir, "share-bg.jpg")),
    ]);
    return {
      fonts: [
        { name: "Inter", data: s, weight: 600 as const, style: "normal" as const },
        { name: "Inter", data: b, weight: 700 as const, style: "normal" as const },
        { name: "Inter", data: x, weight: 800 as const, style: "normal" as const },
      ],
      logo: `data:image/svg+xml;base64,${logo.toString("base64")}`,
      bg: `data:image/jpeg;base64,${bg.toString("base64")}`,
    };
  })();
  return assets;
}

export function trDate(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", weekday: "long", timeZone: "UTC" }).format(d);
}

const LEAGUES: [RegExp, string][] = [
  [/turkish super lig|süper lig|super lig/i, "Süper Lig"],
  [/premier league/i, "Premier Lig"],
  [/champions league/i, "Şampiyonlar Ligi"],
  [/europa league/i, "Avrupa Ligi"],
  [/conference league/i, "Konferans Ligi"],
  [/primera divisi|laliga|la liga/i, "LaLiga"],
  [/turkish cup|türkiye kupas/i, "Türkiye Kupası"],
];
export const leagueTr = (c: string) => LEAGUES.find(([re]) => re.test(c))?.[1] ?? c;

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "." : s);

function Mark({ ok, size }: { ok: boolean | null | undefined; size: number }) {
  const bg = ok === true ? C.green : ok === false ? C.red : "rgba(255,255,255,0.10)";
  return (
    <div style={{ width: size, height: size, borderRadius: size / 2, background: bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, boxShadow: ok === true ? "0 0 24px rgba(59,184,108,0.6)" : "none" }}>
      <svg width={size / 2} height={size / 2} viewBox="0 0 24 24" fill="none" stroke={ok == null ? C.muted : "#0a0f0c"} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
        {ok === true ? <path d="M4 12.5l5 5L20 6.5" /> : ok === false ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M12 6v6l4 2" />}
      </svg>
    </div>
  );
}

function Row({ r, kind, h, top }: { r: ShareRow; kind: ShareKind; h: number; top: boolean }) {
  const k = Math.min(1.25, h / 96);
  const missed = kind === "sonuc" && r.ok === false;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        height: h,
        gap: 22 * k,
        padding: `0 ${26 * k}px`,
        borderRadius: 22,
        background: top ? "linear-gradient(90deg, rgba(64,48,12,0.9), rgba(14,22,16,0.92))" : "linear-gradient(90deg, rgba(22,44,30,0.9), rgba(10,18,13,0.92))",
        border: top ? "2px solid rgba(240,185,63,0.75)" : "1.5px solid rgba(125,255,176,0.22)",
        boxShadow: top ? "0 0 40px rgba(230,173,53,0.25)" : "0 10px 30px rgba(0,0,0,0.35)",
        opacity: missed ? 0.72 : 1,
      }}
    >
      {kind === "tahmin" ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 96 * k, flexShrink: 0 }}>
          <div style={{ display: "flex", fontSize: 32 * k, fontWeight: 800, color: C.ink, letterSpacing: -0.5 }}>{r.time ?? ""}</div>
        </div>
      ) : (
        <Mark ok={r.ok} size={56 * k} />
      )}
      <div style={{ width: 1.5, height: h * 0.55, background: "rgba(125,255,176,0.2)", display: "flex", flexShrink: 0 }} />
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0 }}>
        <div style={{ display: "flex", fontSize: 31 * k, fontWeight: 800, color: C.ink, letterSpacing: -0.6 }}>
          {cut(r.home, 17)} – {cut(r.away, 17)}
        </div>
        <div style={{ display: "flex", alignItems: "center", fontSize: 20 * k, fontWeight: 700, color: C.muted, marginTop: 4 * k }}>
          {top && kind === "tahmin" ? <span style={{ color: C.gold, marginRight: 10 }}>GÜNÜN BANKOSU ·</span> : null}
          {cut(leagueTr(r.competition), 26)}
          {kind === "sonuc" && r.score ? `  ·  ${r.ok == null ? "Canlı" : "MS"} ${r.score}` : ""}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", flexShrink: 0 }}>
        <div
          style={{
            display: "flex",
            fontSize: 27 * k,
            fontWeight: 800,
            color: top ? "#1a1405" : missed ? C.muted : "#7dffb0",
            background: top ? "linear-gradient(180deg,#f6cb62,#d48f17)" : "rgba(59,184,108,0.14)",
            border: top ? "none" : "1.5px solid rgba(125,255,176,0.4)",
            borderRadius: 12,
            padding: `${6 * k}px ${16 * k}px`,
          }}
        >
          {r.label}
        </div>
        <div style={{ display: "flex", fontSize: 20 * k, fontWeight: 700, color: C.gold, marginTop: 6 * k }}>%{Math.round(r.confidence)} güven</div>
      </div>
    </div>
  );
}

export async function renderShare(kind: ShareKind, date: string, rows: ShareRow[]) {
  const { fonts, logo, bg } = await loadAssets();
  const settled = rows.filter((r) => r.ok != null);
  const hit = settled.filter((r) => r.ok).length;
  const n = rows.length;
  const gap = n <= 6 ? 16 : 10;
  // Başlık bloğu: tahmin ~300px, karne ~390px; alt yazı ve kenarlar ~210px
  const avail = H - 210 - (kind === "tahmin" ? 300 : 390);
  const rowH = Math.min(128, Math.floor((avail - gap * Math.max(n - 1, 0)) / Math.max(n, 1)));
  const topIdx = kind === "tahmin" && n ? rows.reduce((b, r, i) => (r.confidence > rows[b].confidence ? i : b), 0) : -1;

  const kicker = (t: string) => (
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
      <div style={{ width: 40, height: 4, borderRadius: 2, background: C.green, display: "flex" }} />
      <div style={{ display: "flex", fontSize: 28, fontWeight: 800, color: C.green, letterSpacing: 5 }}>{t}</div>
    </div>
  );
  const datePill = (
    <div style={{ display: "flex", alignSelf: "flex-start", marginTop: 18, fontSize: 28, fontWeight: 700, color: C.ink, background: "rgba(10,18,13,0.7)", border: "1.5px solid rgba(125,255,176,0.3)", borderRadius: 999, padding: "8px 22px" }}>
      {trDate(date)}
    </div>
  );

  const title =
    kind === "tahmin" ? (
      <div style={{ display: "flex", flexDirection: "column" }}>
        {kicker("GÜNÜN MAÇLARI")}
        <div style={{ display: "flex", fontSize: 92, fontWeight: 800, color: C.ink, letterSpacing: -3.5, marginTop: 12, lineHeight: 1 }}>
          Maç&nbsp;<span style={{ color: C.gold }}>Tahminlerimiz</span>
        </div>
        {datePill}
      </div>
    ) : (
      <div style={{ display: "flex", flexDirection: "column" }}>
        {kicker("GÜNÜN KARNESİ")}
        <div style={{ display: "flex", alignItems: "flex-end", gap: 26, marginTop: 6 }}>
          <div style={{ display: "flex", fontSize: 150, fontWeight: 800, letterSpacing: -6, lineHeight: 1, color: C.ink }}>
            <span style={{ color: hit / Math.max(settled.length, 1) >= 0.7 ? C.green : C.gold }}>{hit}</span>/{settled.length}
          </div>
          <div style={{ display: "flex", fontSize: 36, fontWeight: 800, color: C.muted, paddingBottom: 18 }}>
            {settled.length < n ? `${n - settled.length} maç sürüyor` : hit === n ? "hepsi tuttu" : "tuttu"}
          </div>
        </div>
        {datePill}
      </div>
    );

  return new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", flexDirection: "column", color: C.ink, fontFamily: "Inter", position: "relative", background: C.bg2 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={bg} width={W} height={H} alt="" style={{ position: "absolute", left: 0, top: 0 }} />
        <div style={{ display: "flex", flexDirection: "column", width: W, height: H, padding: "52px 60px 40px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logo} width={60} height={60} alt="" />
              <div style={{ display: "flex", fontSize: 38, fontWeight: 800, letterSpacing: -1 }}>
                Üst&nbsp;<span style={{ color: C.gold }}>Akıl</span>
              </div>
            </div>
            <div style={{ display: "flex", fontSize: 26, fontWeight: 700, color: C.muted }}>@analizustakil</div>
          </div>

          <div style={{ display: "flex", marginTop: 54, marginBottom: 34 }}>{title}</div>

          <div style={{ display: "flex", flexDirection: "column", gap, flexGrow: 1, marginBottom: 20, justifyContent: n <= 5 ? "center" : "flex-start" }}>
            {n ? (
              rows.map((r, i) => <Row key={i} r={r} kind={kind} h={rowH} top={i === topIdx} />)
            ) : (
              <div style={{ display: "flex", fontSize: 32, color: C.muted, marginTop: 40 }}>Bu gün için %75 üstü tahmin yok.</div>
            )}
          </div>

          <div style={{ display: "flex", justifyContent: "center", fontSize: 24, fontWeight: 700, color: "rgba(238,243,239,0.75)" }}>
            Sadece %75+ güven · Tutan da tutmayan da karnede
          </div>
        </div>
      </div>
    ),
    { width: W, height: H, fonts },
  );
}
