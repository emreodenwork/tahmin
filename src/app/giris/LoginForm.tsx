"use client";

import { useState } from "react";

const REASONS: Record<string, string> = {
  bitti: "Üyeliğinin süresi doldu. Yenilemek için bize yaz.",
  cihaz: "Hesabına başka bir cihazdan girildi. Bir hesap aynı anda tek cihazda açık kalır.",
  yok: "Bu hesap artık yok.",
};

export default function LoginForm({ reason }: { reason?: string }) {
  const [u, setU] = useState("");
  const [p, setP] = useState("");
  const [err, setErr] = useState<string | null>(reason && REASONS[reason] ? REASONS[reason] : null);
  const [busy, setBusy] = useState(false);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ u, p }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Giriş yapılamadı");
      window.location.href = "/";
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Giriş yapılamadı");
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.svg" alt="" width={56} height={56} className="login-logo" />
        <h1>Hoş geldiniz</h1>
        <p className="login-sub">Günün tahminlerini, canlı tahminleri ve karnemizi görebilmek için lütfen üye girişi yapınız.</p>
        <label>
          Kullanıcı adı
          <input autoComplete="username" autoCapitalize="none" spellCheck={false} value={u} onChange={(e) => setU(e.target.value)} required />
        </label>
        <label>
          Şifre
          <input type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} required />
        </label>
        {err && <div className="login-err">{err}</div>}
        <button type="submit" disabled={busy}>{busy ? "Giriş yapılıyor…" : "Giriş yap"}</button>
        <div className="login-foot">
          Henüz üye değil misiniz?
          <a href="https://x.com/analizustakil" target="_blank" rel="noopener noreferrer">
            Üyelik için X (Twitter) üzerinden DM: <b>@analizustakil</b>
          </a>
        </div>
      </form>
    </div>
  );
}
