import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { COOKIE, adminPassword, adminUser, cookieOptions, encodeSession, safeEqual } from "@/lib/session";
import { MAX_DEVICES, checkPassword, getMember, normUser, saveMember, tooManyAttempts } from "@/lib/members";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 401) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "?";
  if (await tooManyAttempts(ip)) return fail("Çok fazla deneme. 15 dakika sonra tekrar dene.", 429);

  let body: { u?: string; p?: string };
  try {
    body = await req.json();
  } catch {
    return fail("Eksik bilgi", 400);
  }
  const u = normUser(body.u ?? "");
  const p = body.p ?? "";
  if (!u || !p) return fail("Kullanıcı adı ve şifreyi yaz", 400);
  if (!adminPassword()) return fail("Giriş henüz açılmadı", 503);

  const s = randomBytes(12).toString("base64url");
  const now = Date.now();

  if (u === adminUser()) {
    if (!safeEqual(p, adminPassword())) {
      await tooManyAttempts(ip, true);
      return fail("Kullanıcı adı ya da şifre yanlış");
    }
    const res = NextResponse.json({ ok: true, admin: true });
    res.cookies.set(COOKIE, encodeSession({ u, r: "a", s, c: now }), cookieOptions);
    return res;
  }

  const m = await getMember(u).catch(() => null);
  if (!m || !checkPassword(p, m.hash)) {
    await tooManyAttempts(ip, true);
    return fail("Kullanıcı adı ya da şifre yanlış");
  }
  if (m.until < now) return fail("Üyeliğinin süresi doldu. Yenilemek için bize yaz.", 403);

  // Yeni giriş en eski cihazı kapatır: hesap paylaşılırsa önceki kişi birkaç dakika içinde dışarı düşer
  m.sessions = [...m.sessions, { s, at: now, ua: req.headers.get("user-agent")?.slice(0, 120) }].slice(-MAX_DEVICES);
  m.lastLogin = now;
  await saveMember(m);

  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, encodeSession({ u, r: "m", s, c: now, e: m.until }), cookieOptions);
  return res;
}
