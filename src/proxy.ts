// Giriş kapısı: üye ya da yönetici olmayan kimse siteye giremez. Kasa ve üye yönetimi sadece yöneticiye açık.
import { NextRequest, NextResponse } from "next/server";
import { COOKIE, RECHECK_MS, authEnabled, cookieOptions, decodeSession, encodeSession, hasReadKey } from "@/lib/session";
import { getMember } from "@/lib/members";

const PUBLIC = ["/giris", "/api/auth/", "/api/cron/"];
const ADMIN_ONLY = ["/kasa", "/api/kasa", "/admin", "/api/admin", "/api/durum"];

/** Claude'un gizli anahtarla okuyabildiği adresler (sadece GET; üye girişi ve cihaz sınırına dokunmaz) */
const READ_KEY_PATHS = ["/api/karne", "/api/matches", "/api/live", "/api/nba", "/api/match", "/api/kasa", "/api/durum"];

const starts = (p: string, list: string[]) => list.some((x) => p === x || p.startsWith(x.endsWith("/") ? x : x + "/"));

function deny(req: NextRequest, reason?: string) {
  const p = req.nextUrl.pathname;
  const res = p.startsWith("/api/")
    ? NextResponse.json({ error: "Giriş gerekli" }, { status: 401 })
    : NextResponse.redirect(new URL(`/giris${reason ? `?e=${reason}` : ""}`, req.url));
  if (reason) res.cookies.delete(COOKIE);
  return res;
}

export async function proxy(req: NextRequest) {
  if (!authEnabled()) return NextResponse.next();
  const p = req.nextUrl.pathname;
  if (starts(p, PUBLIC)) return NextResponse.next();
  if (req.method === "GET" && starts(p, READ_KEY_PATHS) && hasReadKey(req)) return NextResponse.next();

  const s = decodeSession(req.cookies.get(COOKIE)?.value);
  if (!s) return deny(req);

  if (s.r !== "a" && starts(p, ADMIN_ONLY)) {
    return p.startsWith("/api/") ? NextResponse.json({ error: "Yetki yok" }, { status: 403 }) : NextResponse.redirect(new URL("/", req.url));
  }
  if (s.r === "a" || Date.now() - s.c < RECHECK_MS) return NextResponse.next();

  // Üye: birkaç dakikada bir depodan doğrula (süre, silinme, başka cihazdan giriş)
  let m;
  try {
    m = await getMember(s.u);
  } catch {
    return NextResponse.next(); // depo geçici hata verirse üyeyi dışarı atma
  }
  if (!m) return deny(req, "yok");
  if (m.until < Date.now()) return deny(req, "bitti");
  if (!m.sessions.some((x) => x.s === s.s)) return deny(req, "cihaz");

  const res = NextResponse.next();
  res.cookies.set(COOKIE, encodeSession({ ...s, c: Date.now(), e: m.until }), cookieOptions);
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|logo.svg|icon-512.png|manifest.webmanifest|robots.txt).*)"],
};
