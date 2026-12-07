import { NextRequest, NextResponse } from "next/server";
import { COOKIE, decodeSession } from "@/lib/session";
import { getMember, saveMember } from "@/lib/members";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const s = decodeSession(req.cookies.get(COOKIE)?.value);
  if (s?.r === "m") {
    const m = await getMember(s.u).catch(() => null);
    if (m) {
      m.sessions = m.sessions.filter((x) => x.s !== s.s);
      await saveMember(m).catch(() => undefined);
    }
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(COOKIE);
  return res;
}
