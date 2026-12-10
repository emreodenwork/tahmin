// Oturum çerezi: imzalı (HMAC) küçük bir JSON. Proxy ve sunucu bileşenleri bunu okur.
import { createHmac, createHash, timingSafeEqual } from "node:crypto";

export const COOKIE = "ua_oturum";
/** Üye oturumu her bu kadar sürede bir depodan yeniden doğrulanır (süre bitti mi, başka cihaz girdi mi) */
export const RECHECK_MS = 5 * 60_000;
export const COOKIE_DAYS = 30;

export interface Session {
  /** kullanıcı adı */
  u: string;
  /** a = yönetici (EMRE), m = üye */
  r: "a" | "m";
  /** oturum kimliği */
  s: string;
  /** son doğrulama zamanı (ms) */
  c: number;
  /** üyelik bitişi (ms), sadece üyede */
  e?: number;
}

export const adminUser = () => (process.env.ADMIN_USER || "admin").trim().toLowerCase();
export const adminPassword = () => process.env.ADMIN_PASSWORD || "";
/** ADMIN_PASSWORD tanımlı değilse giriş kapısı kapalıdır (site eskisi gibi açık çalışır) */
export const authEnabled = () => !!adminPassword();

const secret = () => process.env.AUTH_SECRET || createHash("sha256").update("ust-akil:" + adminPassword()).digest("hex");

const sign = (data: string) => createHmac("sha256", secret()).update(data).digest("base64url");

export function encodeSession(s: Session): string {
  const data = Buffer.from(JSON.stringify(s)).toString("base64url");
  return `${data}.${sign(data)}`;
}

export function decodeSession(v: string | undefined | null): Session | null {
  if (!v) return null;
  const [data, sig] = v.split(".");
  if (!data || !sig) return null;
  const a = Buffer.from(sig);
  const b = Buffer.from(sign(data));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const s = JSON.parse(Buffer.from(data, "base64url").toString()) as Session;
    if (!s.u || !s.s || (s.r !== "a" && s.r !== "m")) return null;
    if (s.r === "a" && s.u !== adminUser()) return null;
    return s;
  } catch {
    return null;
  }
}

export const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: COOKIE_DAYS * 86400,
};

export function safeEqual(a: string, b: string) {
  const x = createHash("sha256").update(a).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
}

/** Claude'un okuma anahtarı: CLAUDE_READ_KEY tanımlıysa ve istek "x-okuma-anahtari" başlığıyla bu anahtarı taşıyorsa true. Sadece okuma (GET) için. */
export function hasReadKey(req: { headers: Headers }): boolean {
  const want = (process.env.CLAUDE_READ_KEY || "").trim();
  const got = (req.headers.get("x-okuma-anahtari") || "").trim();
  if (want.length < 24 || !got) return false;
  const a = createHash("sha256").update(want).digest();
  const b = createHash("sha256").update(got).digest();
  return timingSafeEqual(a, b);
}
