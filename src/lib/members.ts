// Üyeler: Upstash Redis'te "uyeler" hash'i (kullanıcı adı → JSON). Şifreler scrypt ile saklanır.
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cmd, storeEnabled } from "./store";

const KEY = "uyeler";
/** Bir hesapla aynı anda açık kalabilecek cihaz sayısı. Yeni giriş en eskisini kapatır. */
export const MAX_DEVICES = 1;

export interface DeviceSession {
  s: string;
  at: number;
  ua?: string;
}

export interface Member {
  u: string;
  hash: string;
  /** üyelik bitişi (ms) */
  until: number;
  created: number;
  note?: string;
  lastLogin?: number;
  sessions: DeviceSession[];
}

/** Yönetici ekranına giden, şifresiz hali */
export type MemberView = Omit<Member, "hash" | "sessions"> & { devices: number };

/** Kalan gün: bitişe 0 gün varsa da son gün "1 gün" görünür, süre geçince 0 */
export const daysLeft = (until: number, now = Date.now()) => (until <= now ? 0 : Math.max(1, Math.floor((until - now) / 86400_000)));

export const normUser = (u: string) => u.trim().toLowerCase();
export const validUser = (u: string) => /^[a-z0-9._-]{3,24}$/.test(u);

export function hashPassword(p: string) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt$${salt}$${scryptSync(p, salt, 32).toString("hex")}`;
}

export function checkPassword(p: string, stored: string) {
  const [, salt, hex] = stored.split("$");
  if (!salt || !hex) return false;
  const a = scryptSync(p, salt, 32);
  const b = Buffer.from(hex, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function getMember(u: string): Promise<Member | null> {
  if (!storeEnabled()) return null;
  const raw = await cmd<string>(["HGET", KEY, normUser(u)]);
  return raw ? (JSON.parse(raw) as Member) : null;
}

export async function saveMember(m: Member) {
  await cmd(["HSET", KEY, m.u, JSON.stringify(m)]);
}

export async function deleteMember(u: string) {
  await cmd(["HDEL", KEY, normUser(u)]);
}

export async function listMembers(): Promise<Member[]> {
  if (!storeEnabled()) return [];
  const flat = (await cmd<string[]>(["HGETALL", KEY])) ?? [];
  const out: Member[] = [];
  for (let i = 1; i < flat.length; i += 2) out.push(JSON.parse(flat[i]) as Member);
  return out.sort((a, b) => b.until - a.until);
}

export const view = (m: Member): MemberView => ({
  u: m.u,
  until: m.until,
  created: m.created,
  note: m.note,
  lastLogin: m.lastLogin,
  devices: m.sessions.length,
});

/** Bugünden (ya da daha ilerideki bitişten) itibaren N gün sonrasının gün sonu, İstanbul saatiyle */
export function addDays(from: number, days: number) {
  const d = new Date(Math.max(from, Date.now()) + days * 86400_000);
  d.setUTCHours(20, 59, 59, 0); // 23:59 İstanbul
  return d.getTime();
}

/** Başarısız girişleri IP başına sınırla (15 dakikada 10 deneme) */
export async function tooManyAttempts(ip: string, fail = false): Promise<boolean> {
  if (!storeEnabled()) return false;
  const k = `giris:hata:${ip}`;
  try {
    if (fail) {
      const n = (await cmd<number>(["INCR", k])) ?? 0;
      if (n === 1) await cmd(["EXPIRE", k, 900]);
      return n > 10;
    }
    return Number((await cmd<string>(["GET", k])) ?? 0) >= 10;
  } catch {
    return false;
  }
}
