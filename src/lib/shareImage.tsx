// Twitter için paylaşım görselleri: "Günün maçları" ve "Günün karnesi" (yatay 1600x900, 16:9)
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

const W = 1600;
const H = 900;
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

function Row({ r, kind, h, w, top, compact, frozen }: { r: ShareRow; kind: ShareKind; h: number; w: number; top: boolean; compact: boolean; frozen?: boolean }) {
  const k = compact ? Math.min(0.92, h / 120) : Math.min(1.15, h / 110);
  const missed = kind === "sonuc" && r.ok === false;
  const n = compact ? (kind === "sonuc" ? 13 : 15) : 20;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        height: h,
        width: w,
        gap: (compact ? 16 : 20) * k,
        padding: `0 ${24 * k}px`,
        borderRadius: 22,
        background: top ? "linear-gradient(90deg, rgba(64,48,12,0.9), rgba(14,22,16,0.92))" : "linear-gradient(90deg, rgba(22,44,30,0.9), rgba(10,18,13,0.92))",
        border: top ? "2px solid rgba(240,185,63,0.75)" : "1.5px solid rgba(125,255,176,0.22)",
        boxShadow: top ? "0 0 40px rgba(230,173,53,0.25)" : "0 10px 30px rgba(0,0,0,0.35)",
        opacity: missed ? 0.72 : 1,
      }}
    >
      {kind === "tahmin" && compact ? null : kind === "tahmin" ? (
        <div style={{ display: "flex", justifyContent: "center", width: 92 * k, flexShrink: 0, fontSize: 31 * k, fontWeight: 800, color: C.ink, letterSpacing: -0.5 }}>{r.time ?? ""}</div>
      ) : null}
      {compact || kind === "sonuc" ? null : <div style={{ width: 1.5, height: h * 0.55, background: "rgba(125,255,176,0.2)", display: "flex", flexShrink: 0 }} />}
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexShrink: 1, minWidth: 0, overflow: "hidden" }}>
        {compact ? (
          <div style={{ display: "flex", flexDirection: "column", fontSize: 26 * k, fontWeight: 800, color: C.ink, letterSpacing: -0.5, lineHeight: 1.15 }}>
            <div style={{ display: "flex" }}>{cut(r.home, n)}</div>
            <div style={{ display: "flex" }}>{cut(r.away, n)}</div>
          </div>
        ) : (
          <div style={{ display: "flex", fontSize: 31 * k, fontWeight: 800, color: C.ink, letterSpacing: -0.6 }}>
            {cut(r.home, n)} – {cut(r.away, n)}
          </div>
        )}
        <div style={{ display: "flex", alignItems: "center", fontSize: 19 * k, fontWeight: 700, color: C.muted, marginTop: 4 * k }}>
          {top && kind === "tahmin" ? <span style={{ color: C.gold, marginRight: 8 }}>{compact ? "BANKO ·" : "GÜNÜN BANKOSU ·"}</span> : null}
          {compact && kind === "tahmin" && r.time ? <span style={{ color: C.ink, marginRight: 8 }}>{r.time} ·</span> : null}
          {cut(leagueTr(r.competition), compact ? (top ? 9 : 14) : 26)}
          {kind === "sonuc" && r.score ? `  ·  ${r.ok == null ? "Canlı" : compact ? "" : "MS "}${r.score}` : ""}
        </div>
      </div>
      {frozen ? (
        <Frost k={k} confidence={r.confidence} />
      ) : (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", flexShrink: 0 }}>
        <div
          style={{
            display: "flex",
            fontSize: 26 * k,
            fontWeight: 800,
            color: top ? "#1a1405" : missed ? C.muted : "#7dffb0",
            background: top ? "linear-gradient(180deg,#f6cb62,#d48f17)" : "rgba(59,184,108,0.14)",
            border: top ? "none" : "1.5px solid rgba(125,255,176,0.4)",
            borderRadius: 12,
            padding: `${6 * k}px ${14 * k}px`,
          }}
        >
          {r.label}
        </div>
        <div style={{ display: "flex", fontSize: 19 * k, fontWeight: 700, color: C.gold, marginTop: 6 * k }}>%{Math.round(r.confidence)} güven</div>
      </div>
      )}
      {kind === "sonuc" ? <Mark ok={r.ok} size={(compact ? 46 : 58) * k} /> : null}
    </div>
  );
}

// Buzlu tahmin: gerçek tahmin görsele hiç yazılmaz, yerine bulanık sahte yazı + kilit
function Frost({ k, confidence }: { k: number; confidence: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", flexShrink: 0 }}>
      <div
        style={{
          display: "flex",
          position: "relative",
          alignItems: "center",
          justifyContent: "center",
          width: 150 * k,
          height: 44 * k,
          borderRadius: 12,
          background: "rgba(200,235,215,0.16)",
          border: "1.5px solid rgba(220,255,235,0.35)",
          overflow: "hidden",
        }}
      >
        <div style={{ display: "flex", fontSize: 26 * k, fontWeight: 800, color: "#bfffd8", filter: `blur(${7 * k}px)` }}>?.? ÜST</div>
        <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width: 150 * k, height: 44 * k, alignItems: "center", justifyContent: "center" }}>
          <svg width={22 * k} height={22 * k} viewBox="0 0 24 24" fill="none" stroke="#f6cb62" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
            <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
          </svg>
        </div>
      </div>
      <div style={{ display: "flex", fontSize: 19 * k, fontWeight: 700, color: C.gold, marginTop: 6 * k }}>%{Math.round(confidence)} güven</div>
    </div>
  );
}

// Bültende üyelere saklanan maç: takım adları gizli, sadece saat ve güven görünür
function Locked({ r, h, w, compact }: { r: ShareRow; h: number; w: number; compact: boolean }) {
  const k = compact ? Math.min(0.92, h / 120) : Math.min(1.15, h / 110);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        height: h,
        width: w,
        gap: 18 * k,
        padding: `0 ${24 * k}px`,
        borderRadius: 22,
        background: "linear-gradient(90deg, rgba(64,48,12,0.92), rgba(14,22,16,0.94))",
        border: "2px dashed rgba(240,185,63,0.8)",
        boxShadow: "0 0 40px rgba(230,173,53,0.28)",
      }}
    >
      <div style={{ width: 54 * k, height: 54 * k, borderRadius: 14, background: "linear-gradient(180deg,#f6cb62,#d48f17)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <svg width={28 * k} height={28 * k} viewBox="0 0 24 24" fill="none" stroke="#1a1405" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
          <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
        </svg>
      </div>
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, flexShrink: 1, minWidth: 0, overflow: "hidden" }}>
        <div style={{ display: "flex", fontSize: (compact ? 26 : 31) * k, fontWeight: 800, color: C.gold, letterSpacing: -0.5 }}>Üyelere özel maç</div>
        <div style={{ display: "flex", fontSize: 19 * k, fontWeight: 700, color: C.muted, marginTop: 4 * k }}>
          {r.time ? `${r.time} · ` : ""}Günün bankosu{compact ? "" : " · Tamamı için DM"}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", flexShrink: 0 }}>
        <div style={{ display: "flex", fontSize: 26 * k, fontWeight: 800, color: "rgba(246,203,98,0.85)", letterSpacing: 4 }}>• • •</div>
        <div style={{ display: "flex", fontSize: 19 * k, fontWeight: 700, color: C.gold, marginTop: 6 * k }}>%{Math.round(r.confidence)} güven</div>
      </div>
    </div>
  );
}

// Karne: tahmin görselinden farklı, sonuç odaklı görünüm (halka, skor kutuları, altın vurgu)
async function renderKarne(date: string, rows: ShareRow[]) {
  const { fonts, logo, bg } = await loadAssets();
  const settled = rows.filter((r) => r.ok != null);
  const hit = settled.filter((r) => r.ok).length;
  const n = rows.length;
  const pct = settled.length ? hit / settled.length : 0;
  const good = pct >= 0.7;
  const ring = good ? C.green : C.gold;
  const PAD = 64;
  const LEFT = 560;
  const cols = n > 6 ? 2 : 1;
  const perCol = Math.ceil(n / cols) || 1;
  const areaW = W - LEFT - PAD;
  const colGap = 40;
  const colW = Math.floor((areaW - colGap * (cols - 1)) / cols);
  const headH = 44;
  const rowH = Math.min(124, Math.floor((H - PAD * 2 - headH - 20) / perCol));
  const k = Math.min(1, rowH / 110) * (cols > 1 ? 0.86 : 1);
  const R = 150;
  const circ = 2 * Math.PI * R;
  const columns = Array.from({ length: cols }, (_, c) => rows.slice(c * perCol, (c + 1) * perCol));
  const head = (
    <div style={{ display: "flex", alignItems: "center", height: headH, fontSize: 17, fontWeight: 800, letterSpacing: 3, color: "rgba(238,243,239,0.5)", borderBottom: "2px solid rgba(240,185,63,0.5)" }}>
      <div style={{ display: "flex", flexGrow: 1 }}>MAÇ</div>
      <div style={{ display: "flex", width: 176 * k, justifyContent: "flex-end" }}>SKOR</div>
    </div>
  );
  return new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", color: C.ink, fontFamily: "Inter", position: "relative", background: C.bg2 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={bg} width={W} height={H} alt="" style={{ position: "absolute", left: 0, top: 0 }} />
        <div style={{ position: "absolute", left: -200, top: 100, width: 1000, height: 800, display: "flex", backgroundImage: `radial-gradient(circle at 50% 50%, ${good ? "rgba(59,184,108,0.28)" : "rgba(230,173,53,0.25)"} 0%, rgba(0,0,0,0) 60%)` }} />
        <div style={{ position: "absolute", left: 0, top: 0, width: 8, height: H, display: "flex", backgroundImage: "linear-gradient(180deg,#f6cb62,#d48f17)" }} />
        <div style={{ display: "flex", width: W, height: H, padding: PAD }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between", width: LEFT - PAD, flexShrink: 0, paddingRight: 40 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14, alignSelf: "flex-start" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logo} width={60} height={60} alt="" />
              <div style={{ display: "flex", fontSize: 38, fontWeight: 800, letterSpacing: -1 }}>
                Üst&nbsp;<span style={{ color: C.gold }}>Akıl</span>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
              <div style={{ display: "flex", fontSize: 26, fontWeight: 800, color: C.gold, letterSpacing: 6, marginBottom: 22 }}>GÜNÜN KARNESİ</div>
              <div style={{ display: "flex", position: "relative", width: 2 * R + 40, height: 2 * R + 40, alignItems: "center", justifyContent: "center" }}>
                <svg width={2 * R + 40} height={2 * R + 40} viewBox={`0 0 ${2 * R + 40} ${2 * R + 40}`} style={{ position: "absolute", left: 0, top: 0 }}>
                  <circle cx={R + 20} cy={R + 20} r={R} fill="rgba(10,18,13,0.75)" stroke="rgba(255,255,255,0.09)" strokeWidth="18" />
                  <circle cx={R + 20} cy={R + 20} r={R} fill="none" stroke={ring} strokeWidth="18" strokeLinecap="round" strokeDasharray={`${circ * Math.max(pct, 0.001)} ${circ}`} transform={`rotate(-90 ${R + 20} ${R + 20})`} />
                </svg>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                  <div style={{ display: "flex", fontSize: `${hit}/${settled.length}`.length > 3 ? 92 : 118, fontWeight: 800, letterSpacing: -4, lineHeight: 1 }}>
                    <span style={{ color: ring }}>{hit}</span>/{settled.length}
                  </div>
                  <div style={{ display: "flex", fontSize: 26, fontWeight: 800, color: C.muted, marginTop: 8, letterSpacing: 2 }}>
                    {settled.length < n ? `${n - settled.length} MAÇ SÜRÜYOR` : hit === n ? "HEPSİ TUTTU" : "TUTTU"}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", marginTop: 26, fontSize: 28, fontWeight: 700, color: C.ink }}>{trDate(date)}</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", fontSize: 21, fontWeight: 700, color: "rgba(238,243,239,0.7)", gap: 4 }}>
              <div style={{ display: "flex", color: C.ink, fontSize: 26 }}>@analizustakil</div>
              <div style={{ display: "flex" }}>Tutan da tutmayan da karnede</div>
            </div>
          </div>

          <div style={{ display: "flex", gap: colGap, flexGrow: 1, alignItems: "center", paddingLeft: 40, borderLeft: "1.5px solid rgba(240,185,63,0.25)" }}>
            {columns.map((col, c) => (
              <div key={c} style={{ display: "flex", flexDirection: "column", width: colW - (c === 0 ? 40 : 0) }}>
                {head}
                {col.map((r, i) => {
                  const missed = r.ok === false;
                  return (
                    <div key={i} style={{ display: "flex", alignItems: "center", height: rowH, borderBottom: "1px solid rgba(255,255,255,0.09)", opacity: missed ? 0.75 : 1 }}>
                      <div style={{ display: "flex", flexDirection: "column", width: colW - (c === 0 ? 40 : 0) - 176 * k, flexShrink: 0, overflow: "hidden" }}>
                        {cols > 1 ? (
                          <div style={{ display: "flex", flexDirection: "column", fontSize: 27 * k, fontWeight: 800, letterSpacing: -0.5, lineHeight: 1.12 }}>
                            <div style={{ display: "flex" }}>{cut(r.home, 15)}</div>
                            <div style={{ display: "flex" }}>{cut(r.away, 15)}</div>
                          </div>
                        ) : (
                          <div style={{ display: "flex", fontSize: 30 * k, fontWeight: 800, letterSpacing: -0.6 }}>
                            {cut(r.home, 18)} – {cut(r.away, 18)}
                          </div>
                        )}
                        <div style={{ display: "flex", alignItems: "center", marginTop: 6 * k, fontSize: 19 * k, fontWeight: 700, color: C.muted }}>
                          <span style={{ color: missed ? C.muted : C.gold, marginRight: 10, fontWeight: 800 }}>{r.label}</span>
                          {cols > 1 ? `%${Math.round(r.confidence)}` : `${cut(leagueTr(r.competition), 22)} · %${Math.round(r.confidence)} güven`}
                        </div>
                      </div>
                      <div style={{ display: "flex", width: 112 * k, justifyContent: "center", flexShrink: 0 }}>
                        <div style={{ display: "flex", fontSize: 30 * k, fontWeight: 800, color: C.ink, background: "rgba(255,255,255,0.07)", border: "1.5px solid rgba(255,255,255,0.14)", borderRadius: 12, padding: `${6 * k}px ${14 * k}px` }}>
                          {r.score ? r.score.replace("-", " - ") : "–"}
                        </div>
                      </div>
                      <div style={{ display: "flex", width: 64 * k, justifyContent: "flex-end", flexShrink: 0 }}>
                        <Mark ok={r.ok} size={52 * k} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    { width: W, height: H, fonts },
  );
}

export async function renderShare(kind: ShareKind, date: string, rows: ShareRow[], opts: { locked?: boolean; frozen?: boolean } = {}) {
  if (kind === "sonuc") return renderKarne(date, rows);
  const { fonts, logo, bg } = await loadAssets();
  const settled = rows.filter((r) => r.ok != null);
  const hit = settled.filter((r) => r.ok).length;
  const n = rows.length;
  const topIdx = kind === "tahmin" && n ? rows.reduce((b, r, i) => (r.confidence > rows[b].confidence ? i : b), 0) : -1;

  // Sağ alan: 5 maça kadar tek sütun, fazlası iki sütun
  const PAD = 64;
  const LEFT = 600;
  const areaW = W - LEFT - PAD;
  const areaH = H - PAD * 2;
  const cols = n > 5 ? 2 : 1;
  const perCol = Math.ceil(n / cols) || 1;
  const gap = 16;
  const rowH = Math.min(136, Math.floor((areaH - gap * (perCol - 1)) / perCol));
  const colW = Math.floor((areaW - gap * (cols - 1)) / cols);
  const columns = Array.from({ length: cols }, (_, c) => rows.map((r, i) => ({ r, i })).slice(c * perCol, (c + 1) * perCol));

  const kicker = (t: string) => (
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
      <div style={{ width: 40, height: 4, borderRadius: 2, background: C.green, display: "flex" }} />
      <div style={{ display: "flex", fontSize: 26, fontWeight: 800, color: C.green, letterSpacing: 5 }}>{t}</div>
    </div>
  );
  const datePill = (
    <div style={{ display: "flex", alignSelf: "flex-start", marginTop: 26, fontSize: 28, fontWeight: 700, color: C.ink, background: "rgba(10,18,13,0.7)", border: "1.5px solid rgba(125,255,176,0.3)", borderRadius: 999, padding: "8px 22px" }}>
      {trDate(date)}
    </div>
  );

  const title =
    kind === "tahmin" ? (
      <div style={{ display: "flex", flexDirection: "column" }}>
        {kicker(opts.frozen ? "BUGÜNÜN MAÇLARI" : opts.locked ? "AKŞAM BÜLTENİ" : "GÜNÜN MAÇLARI")}
        <div style={{ display: "flex", flexDirection: "column", fontSize: 76, fontWeight: 800, color: C.ink, letterSpacing: -2.5, marginTop: 14, lineHeight: 1.02 }}>
          <div style={{ display: "flex" }}>Maç</div>
          <div style={{ display: "flex", color: C.gold }}>Tahminlerimiz</div>
        </div>
        {datePill}
      </div>
    ) : (
      <div style={{ display: "flex", flexDirection: "column" }}>
        {kicker("GÜNÜN KARNESİ")}
        <div style={{ display: "flex", fontSize: 170, fontWeight: 800, letterSpacing: -7, lineHeight: 1, color: C.ink, marginTop: 10 }}>
          <span style={{ color: hit / Math.max(settled.length, 1) >= 0.7 ? C.green : C.gold }}>{hit}</span>/{settled.length}
        </div>
        <div style={{ display: "flex", fontSize: 36, fontWeight: 800, color: C.muted, marginTop: 4 }}>
          {settled.length < n ? `${n - settled.length} maç sürüyor` : hit === n ? "Hepsi tuttu" : "Tahmin tuttu"}
        </div>
        {datePill}
      </div>
    );

  return new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", color: C.ink, fontFamily: "Inter", position: "relative", background: C.bg2 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={bg} width={W} height={H} alt="" style={{ position: "absolute", left: 0, top: 0 }} />
        <div style={{ display: "flex", width: W, height: H, padding: PAD }}>
          <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: LEFT - PAD, flexShrink: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logo} width={60} height={60} alt="" />
              <div style={{ display: "flex", fontSize: 38, fontWeight: 800, letterSpacing: -1 }}>
                Üst&nbsp;<span style={{ color: C.gold }}>Akıl</span>
              </div>
            </div>
            {title}
            <div style={{ display: "flex", flexDirection: "column", fontSize: 22, fontWeight: 700, color: "rgba(238,243,239,0.7)", gap: 6 }}>
              <div style={{ display: "flex", color: C.ink, fontSize: 26 }}>@analizustakil</div>
              <div style={{ display: "flex" }}>Sadece %75+ güven</div>
              {opts.frozen ? (
                <div style={{ display: "flex", color: C.gold }}>Tahminleri görmek için üye ol: DM</div>
              ) : opts.locked ? (
                <div style={{ display: "flex", color: C.gold }}>Tamamı için üyelik: DM</div>
              ) : (
                <div style={{ display: "flex" }}>Tutan da tutmayan da karnede</div>
              )}
            </div>
          </div>

          <div style={{ display: "flex", gap, flexGrow: 1, alignItems: "center" }}>
            {n ? (
              columns.map((col, c) => (
                <div key={c} style={{ display: "flex", flexDirection: "column", gap, width: colW, height: areaH, justifyContent: "center" }}>
                  {col.map(({ r, i }) => (
                    opts.locked && !opts.frozen && i === topIdx ? (
                      <Locked key={i} r={r} h={rowH} w={colW} compact={cols > 1} />
                    ) : (
                      <Row key={i} r={r} kind={kind} h={rowH} w={colW} top={!opts.locked && !opts.frozen && i === topIdx} compact={cols > 1} frozen={opts.frozen} />
                    )
                  ))}
                </div>
              ))
            ) : (
              <div style={{ display: "flex", fontSize: 32, color: C.muted }}>Bu gün için %75 üstü tahmin yok.</div>
            )}
          </div>
        </div>
      </div>
    ),
    { width: W, height: H, fonts },
  );
}
