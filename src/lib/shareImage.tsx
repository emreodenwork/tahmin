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

let assets: Promise<{ fonts: { name: string; data: Buffer; weight: 600 | 700 | 800; style: "normal" }[]; logo: string }> | null = null;
function loadAssets() {
  assets ??= (async () => {
    const dir = join(process.cwd(), "src/assets/fonts");
    const [s, b, x, logo] = await Promise.all([
      readFile(join(dir, "Inter-SemiBold.otf")),
      readFile(join(dir, "Inter-Bold.otf")),
      readFile(join(dir, "Inter-ExtraBold.otf")),
      readFile(join(process.cwd(), "public/logo.svg")),
    ]);
    return {
      fonts: [
        { name: "Inter", data: s, weight: 600 as const, style: "normal" as const },
        { name: "Inter", data: b, weight: 700 as const, style: "normal" as const },
        { name: "Inter", data: x, weight: 800 as const, style: "normal" as const },
      ],
      logo: `data:image/svg+xml;base64,${logo.toString("base64")}`,
    };
  })();
  return assets;
}

export function trDate(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", weekday: "long", timeZone: "UTC" }).format(d);
}

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "." : s);

function Mark({ ok }: { ok: boolean | null | undefined }) {
  const bg = ok === true ? C.green : ok === false ? C.red : "rgba(255,255,255,0.10)";
  return (
    <div style={{ width: 52, height: 52, borderRadius: 26, background: bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={ok == null ? C.muted : "#0a0f0c"} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
        {ok === true ? <path d="M4 12.5l5 5L20 6.5" /> : ok === false ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M12 6v6l4 2" />}
      </svg>
    </div>
  );
}

function Row({ r, kind, h }: { r: ShareRow; kind: ShareKind; h: number }) {
  const big = h >= 90;
  return (
    <div style={{ display: "flex", alignItems: "center", height: h, borderBottom: `1px solid ${C.line}`, gap: 22 }}>
      {kind === "tahmin" ? (
        <div style={{ width: 92, fontSize: big ? 28 : 24, fontWeight: 700, color: C.muted, display: "flex", flexShrink: 0 }}>{r.time ?? ""}</div>
      ) : (
        <Mark ok={r.ok} />
      )}
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0 }}>
        <div style={{ display: "flex", fontSize: big ? 31 : 27, fontWeight: 800, color: C.ink, letterSpacing: -0.5 }}>
          {cut(r.home, 18)} – {cut(r.away, 18)}
        </div>
        <div style={{ display: "flex", fontSize: big ? 21 : 19, fontWeight: 600, color: C.muted, marginTop: 3 }}>
          {cut(r.competition, 30)}
          {kind === "sonuc" && r.score ? `  ·  ${r.ok == null ? "Canlı" : "MS"} ${r.score}` : ""}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", flexShrink: 0 }}>
        <div
          style={{
            display: "flex",
            fontSize: big ? 26 : 23,
            fontWeight: 800,
            color: kind === "sonuc" && r.ok === false ? C.muted : C.green,
            background: "rgba(59,184,108,0.12)",
            border: `1.5px solid rgba(59,184,108,0.35)`,
            borderRadius: 12,
            padding: "6px 14px",
          }}
        >
          {r.label}
        </div>
        <div style={{ display: "flex", fontSize: big ? 20 : 18, fontWeight: 700, color: C.gold, marginTop: 5 }}>%{Math.round(r.confidence)} güven</div>
      </div>
    </div>
  );
}

export async function renderShare(kind: ShareKind, date: string, rows: ShareRow[]) {
  const { fonts, logo } = await loadAssets();
  const settled = rows.filter((r) => r.ok != null);
  const hit = settled.filter((r) => r.ok).length;
  const rowH = rows.length <= 6 ? 112 : rows.length <= 8 ? 100 : 88;

  const title =
    kind === "tahmin" ? (
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: C.green, letterSpacing: 3 }}>GÜNÜN TAHMİNLERİ</div>
        <div style={{ display: "flex", fontSize: 76, fontWeight: 800, color: C.ink, letterSpacing: -2, marginTop: 6 }}>
          {rows.length} maç,&nbsp;<span style={{ color: C.gold }}>%75+</span>&nbsp;güven
        </div>
      </div>
    ) : (
      <div style={{ display: "flex", alignItems: "flex-end", gap: 28 }}>
        <div style={{ display: "flex", fontSize: 150, fontWeight: 800, letterSpacing: -6, lineHeight: 1, color: C.ink }}>
          <span style={{ color: hit / Math.max(settled.length, 1) >= 0.7 ? C.green : C.gold }}>{hit}</span>/{settled.length}
        </div>
        <div style={{ display: "flex", flexDirection: "column", paddingBottom: 14 }}>
          <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: C.green, letterSpacing: 3 }}>GÜNÜN SONUCU</div>
          <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: C.muted, marginTop: 6 }}>
            {settled.length < rows.length ? `${rows.length - settled.length} maç sürüyor` : "tahmin tuttu"}
          </div>
        </div>
      </div>
    );

  return new ImageResponse(
    (
      <div
        style={{
          width: W,
          height: H,
          display: "flex",
          flexDirection: "column",
          backgroundImage: `radial-gradient(circle at 85% 8%, #1f3b29 0%, ${C.bg1} 35%, ${C.bg2} 85%)`,
          color: C.ink,
          fontFamily: "Inter",
          padding: "56px 64px 0",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} width={64} height={64} alt="" />
            <div style={{ display: "flex", fontSize: 40, fontWeight: 800, letterSpacing: -1 }}>
              Üst&nbsp;<span style={{ color: C.gold }}>Akıl</span>
            </div>
          </div>
          <div style={{ display: "flex", fontSize: 28, fontWeight: 700, color: C.muted }}>{trDate(date)}</div>
        </div>

        <div style={{ display: "flex", marginTop: 52, marginBottom: 28 }}>{title}</div>

        <div style={{ display: "flex", flexDirection: "column", borderTop: `1px solid ${C.line}`, flexGrow: 1 }}>
          {rows.length ? (
            rows.map((r, i) => <Row key={i} r={r} kind={kind} h={rowH} />)
          ) : (
            <div style={{ display: "flex", fontSize: 32, color: C.muted, marginTop: 40 }}>Bu gün için %75 üstü tahmin yok.</div>
          )}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            height: 96,
            margin: "0 -64px",
            padding: "0 64px",
            background: "rgba(0,0,0,0.3)",
            borderTop: `1px solid ${C.line}`,
            fontSize: 26,
            fontWeight: 700,
            color: C.muted,
          }}
        >
          <div style={{ display: "flex", color: C.ink }}>@analizustakil</div>
          <div style={{ display: "flex" }}>Sadece %75+ güven · Her tahmin karnede</div>
        </div>
      </div>
    ),
    { width: W, height: H, fonts },
  );
}
