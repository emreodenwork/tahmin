import { isHidden } from "@/data/hiddenMatches";
// Sunucu tarafı kalıcı kayıt: Upstash Redis (Vercel Marketplace, ücretsiz katman) REST API'si.
// Ortam değişkenleri yoksa kayıt kapalıdır ve uygulama eskisi gibi çalışır.

import type { Market } from "./model";

// Vercel entegrasyonu değişkenlere özel önek ekleyebilir (ör. STORAGE_KV_REST_API_URL); sonek ile de bul
const env = (...suffixes: string[]) => {
  for (const s of suffixes) if (process.env[s]) return process.env[s];
  const k = Object.keys(process.env).find((x) => suffixes.some((s) => x.endsWith(s)) && process.env[x]);
  return k ? process.env[k] : undefined;
};
const URL_ = () => env("KV_REST_API_URL", "UPSTASH_REDIS_REST_URL");
const TOKEN = () => env("KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_TOKEN");

export const storeEnabled = () => !!(URL_() && TOKEN());

export async function cmd<T>(args: (string | number)[]): Promise<T | null> {
  const res = await fetch(URL_()!, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN()}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Kayıt deposu ${res.status}`);
  const j = (await res.json()) as { result: T | null };
  return j.result;
}

/** Bir günün verilmiş önerisi: ilk görüldüğü andaki öneri ve güven sabit kalır, sonucu sonradan işlenir */
export interface StoredPick {
  matchId: string;
  home: string;
  away: string;
  competition: string;
  utcDate: string;
  market: Market;
  label: string;
  confidence: number;
  /** Kalibrasyondan önceki ham güven */
  raw?: number;
  ok?: boolean;
  score?: string;
  /** Öneri verildiğinde piyasa oranı (varsa) */
  odds?: number;
  /** Oran, büronun başka çizgisinden tahmin edildi */
  oddsEst?: boolean;
  /** Aynı maçta verilen diğer öneriler (%70+ sinyaller) */
  signals?: { market: Market; label: string; confidence: number; raw?: number; ok?: boolean }[];
}

const key = (date: string) => `picks:${date}`;

export async function readPicks(date: string): Promise<StoredPick[]> {
  if (!storeEnabled()) return [];
  try {
    const raw = await cmd<string>(["GET", key(date)]);
    return raw ? (JSON.parse(raw) as StoredPick[]).filter((p) => !isHidden(date, p.home, p.away)) : [];
  } catch {
    return [];
  }
}

export async function writePicks(date: string, picks: StoredPick[]) {
  if (!storeEnabled()) return;
  try {
    await cmd(["SET", key(date), JSON.stringify(picks)]);
  } catch {
    /* kayıt yazılamazsa sayfa yine çalışır */
  }
}

/** Yeni önerileri ekler, var olanların sonucunu günceller; değişiklik varsa yazar */
export async function mergePicks(date: string, incoming: StoredPick[]): Promise<StoredPick[]> {
  const old = await readPicks(date);
  const now = Date.now();
  const started = (p: StoredPick) => Date.parse(p.utcDate) <= now;
  // Başlamış maçların önerisi sabittir; başlamamış maçlar güncel listeyi izler
  const list = old.filter((x) => started(x) || incoming.some((p) => p.matchId === x.matchId));
  let changed = list.length !== old.length;
  for (const p of incoming) {
    const i = list.findIndex((x) => x.matchId === p.matchId);
    if (i < 0) {
      list.push(p);
      changed = true;
      continue;
    }
    const x = list[i];
    if (!started(x)) {
      if (JSON.stringify(x) !== JSON.stringify(p)) {
        list[i] = p;
        changed = true;
      }
    } else if (p.ok != null && x.market === p.market && (x.ok !== p.ok || x.score !== p.score)) {
      list[i] = { ...x, ok: p.ok, score: p.score };
      changed = true;
    } else if (x.odds == null && p.odds != null && x.market === p.market) {
      list[i] = { ...x, odds: p.odds, oddsEst: p.oddsEst };
      changed = true;
    }
  }
  if (changed) await writePicks(date, list);
  return list;
}

/** Genel amaçlı JSON kaydı (kasa defteri vb.) */
export async function getJSON<T>(k: string): Promise<T | null> {
  if (!storeEnabled()) return null;
  const raw = await cmd<string>(["GET", k]);
  return raw ? (JSON.parse(raw) as T) : null;
}

export async function setJSON(k: string, v: unknown) {
  if (!storeEnabled()) throw new Error("Kayıt deposu bağlı değil");
  await cmd(["SET", k, JSON.stringify(v)]);
}

/** Depo bağlantısını dener (durum sayfası için) */
export async function pingStore(): Promise<string> {
  if (!storeEnabled()) return "kapalı (ortam değişkenleri yok)";
  try {
    const r = await cmd<string>(["PING"]);
    return r === "PONG" ? "çalışıyor" : `beklenmeyen yanıt: ${r}`;
  } catch (e) {
    return `hata: ${e instanceof Error ? e.message : String(e)}`;
  }
}
