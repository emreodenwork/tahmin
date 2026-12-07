"use client";

import { useEffect, useState } from "react";
import type { MemberView } from "@/lib/members";

const PRICE = 750;
const GOAL = 100;
const tl = (n: number) => n.toLocaleString("tr-TR") + " ₺";
const date = (ms: number) => new Date(ms).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" });
const ago = (ms?: number) => {
  if (!ms) return "hiç girmedi";
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 60) return `${m} dk önce`;
  if (m < 1440) return `${Math.round(m / 60)} saat önce`;
  return `${Math.round(m / 1440)} gün önce`;
};
const daysLeft = (until: number) => (until <= Date.now() ? 0 : Math.max(1, Math.floor((until - Date.now()) / 86400_000)));
const genPass = () => {
  const a = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => a[x % a.length]).join("");
};

export default function Admin() {
  const [list, setList] = useState<MemberView[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [u, setU] = useState("");
  const [p, setP] = useState(genPass);
  const [days, setDays] = useState("30");
  const [note, setNote] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/admin/uyeler", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => (j.members ? setList(j.members) : setErr(j.error || "Yüklenemedi")))
      .catch(() => setErr("Yüklenemedi"));
  }, []);

  async function act(body: Record<string, unknown>) {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/admin/uyeler", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Hata");
      setList(j.members);
      return j.members as MemberView[];
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Hata");
      return null;
    } finally {
      setBusy(false);
      setSure(null);
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const name = u.trim().toLowerCase();
    const list = await act({ action: "add", u: name, p, days: Number(days) || 30, note });
    const m = list && list.find((x) => x.u === name);
    if (m) {
      setCreated(`Üst Akıl üyeliğin hazır ✅\nGiriş: ${window.location.origin}\nKullanıcı adı: ${name}\nŞifre: ${p}\nBitiş: ${date(m.until)}`);
      setU("");
      setNote("");
      setP(genPass());
    }
  }

  async function newPass(name: string) {
    const np = genPass();
    if (await act({ action: "password", u: name, p: np })) setCreated(`Yeni şifren: ${np}\nKullanıcı adı: ${name}\nGiriş: ${window.location.origin}`);
  }

  const active = list?.filter((m) => daysLeft(m.until) > 0).length ?? 0;

  return (
    <div className="adm">
      <header className="kt-head">
        <h1>Üyeler</h1>
        <p>Üye ekle, süresini uzat, şifresini yenile. Bir hesap aynı anda tek cihazda açık kalır.</p>
      </header>

      <section className="adm-stats">
        <div><span>Aktif üye</span><b>{active}</b></div>
        <div><span>Aylık gelir</span><b className="g">{tl(active * PRICE)}</b></div>
        <div><span>Hedef</span><b>{active} / {GOAL}</b></div>
      </section>
      <div className="kt-bar adm-goal" aria-hidden>
        <i className="ok" style={{ flex: active }} />
        <i className="wait" style={{ flex: Math.max(0, GOAL - active) }} />
      </div>

      <form className="adm-add" onSubmit={add}>
        <h2>Yeni üye</h2>
        <div className="adm-row">
          <label>Kullanıcı adı<input value={u} onChange={(e) => setU(e.target.value)} placeholder="ahmet34" autoCapitalize="none" required /></label>
          <label>Şifre
            <span className="adm-pass">
              <input value={p} onChange={(e) => setP(e.target.value)} required minLength={6} />
              <button type="button" className="chip" onClick={() => setP(genPass())}>Yeni</button>
            </span>
          </label>
          <label className="adm-days">Gün<input inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} /></label>
        </div>
        <label>Not (isteğe bağlı)<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Twitter: @ahmet" /></label>
        <button className="chip on" disabled={busy || !u}>Üye ekle</button>
      </form>

      {created && (
        <div className="adm-created">
          <pre>{created}</pre>
          <div>
            <button className="chip on" onClick={() => navigator.clipboard?.writeText(created)}>Kopyala</button>
            <button className="chip" onClick={() => setCreated(null)}>Kapat</button>
          </div>
        </div>
      )}

      {err && <div className="login-err">{err}</div>}
      {!list && !err && <div className="empty">Yükleniyor…</div>}
      {list && list.length === 0 && <div className="empty">Henüz üye yok.</div>}

      <div className="adm-list">
        {list?.map((m) => {
          const d = daysLeft(m.until);
          return (
            <article key={m.u} className="adm-m">
              <div className="adm-m-top">
                <div>
                  <b>{m.u}</b>
                  {m.note && <small> · {m.note}</small>}
                  <small className="adm-m-sub">Son giriş: {ago(m.lastLogin)} · bitiş {date(m.until)}</small>
                </div>
                <span className={`adm-left ${d <= 0 ? "no" : d <= 3 ? "warn" : "ok"}`}>{d <= 0 ? "Bitti" : `${d} gün`}</span>
              </div>
              <div className="adm-acts">
                <button className="chip on" disabled={busy} onClick={() => act({ action: "extend", u: m.u, days: 30 })}>+30 gün</button>
                <button className="chip" disabled={busy} onClick={() => newPass(m.u)}>Yeni şifre</button>
                {m.devices > 0 && <button className="chip" disabled={busy} onClick={() => act({ action: "kick", u: m.u })}>Çıkış yaptır</button>}
                {sure === m.u ? (
                  <button className="chip del" disabled={busy} onClick={() => act({ action: "delete", u: m.u })}>Emin misin? Sil</button>
                ) : (
                  <button className="chip" onClick={() => setSure(m.u)}>Sil</button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
