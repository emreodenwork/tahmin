// Üye yönetimi (sadece yönetici; proxy ayrıca kontrol eder)
import { NextRequest, NextResponse } from "next/server";
import { COOKIE, decodeSession } from "@/lib/session";
import { addDays, deleteMember, getMember, hashPassword, listMembers, normUser, saveMember, validUser, view } from "@/lib/members";
import { adminUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const isAdmin = (req: NextRequest) => decodeSession(req.cookies.get(COOKIE)?.value)?.r === "a";
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(req: NextRequest) {
  if (!isAdmin(req)) return err("Yetki yok", 403);
  try {
    return NextResponse.json({ members: (await listMembers()).map(view) });
  } catch (e) {
    return err(e instanceof Error ? e.message : "Hata", 500);
  }
}

type Body =
  | { action: "add"; u: string; p: string; days: number; note?: string }
  | { action: "extend"; u: string; days: number }
  | { action: "password"; u: string; p: string }
  | { action: "kick"; u: string }
  | { action: "delete"; u: string };

export async function POST(req: NextRequest) {
  if (!isAdmin(req)) return err("Yetki yok", 403);
  try {
    const b = (await req.json()) as Body;
    const u = normUser(b.u ?? "");
    if (b.action === "add") {
      if (!validUser(u)) return err("Kullanıcı adı 3-24 karakter olmalı: harf, rakam, nokta, tire");
      if (u === adminUser()) return err("Bu ad yöneticiye ayrılmış");
      if ((b.p ?? "").length < 6) return err("Şifre en az 6 karakter olmalı");
      if (await getMember(u)) return err("Bu kullanıcı adı zaten var");
      await saveMember({ u, hash: hashPassword(b.p), until: addDays(Date.now(), Math.max(1, b.days || 30)), created: Date.now(), note: b.note?.slice(0, 80) || undefined, sessions: [] });
    } else {
      const m = await getMember(u);
      if (!m) return err("Üye bulunamadı", 404);
      if (b.action === "delete") await deleteMember(u);
      else {
        if (b.action === "extend") m.until = addDays(m.until, b.days || 30);
        if (b.action === "password") {
          if ((b.p ?? "").length < 6) return err("Şifre en az 6 karakter olmalı");
          m.hash = hashPassword(b.p);
          m.sessions = [];
        }
        if (b.action === "kick") m.sessions = [];
        await saveMember(m);
      }
    }
    return NextResponse.json({ members: (await listMembers()).map(view) });
  } catch (e) {
    return err(e instanceof Error ? e.message : "Hata", 500);
  }
}
