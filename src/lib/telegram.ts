// Telegram bildirimi. Kurulum: BotFather'dan bot oluştur, bota bir mesaj yaz,
// Vercel'e TELEGRAM_BOT_TOKEN ekle. TELEGRAM_CHAT_ID yoksa bota en son yazan sohbet kullanılır.

const api = (method: string) => `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`;

async function chatId(): Promise<string> {
  if (process.env.TELEGRAM_CHAT_ID) return process.env.TELEGRAM_CHAT_ID;
  const res = await fetch(api("getUpdates"), { cache: "no-store" });
  const j = (await res.json()) as { ok: boolean; result?: { message?: { chat: { id: number } } }[] };
  const last = j.result?.reverse().find((u) => u.message?.chat.id);
  if (!last?.message) throw new Error("Sohbet bulunamadı: Telegram'da bota bir mesaj (ör. /start) gönder ve tekrar dene.");
  return String(last.message.chat.id);
}

export async function sendTelegram(html: string) {
  if (!process.env.TELEGRAM_BOT_TOKEN) throw new Error("TELEGRAM_BOT_TOKEN tanımlı değil");
  const res = await fetch(api("sendMessage"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: await chatId(), text: html, parse_mode: "HTML", disable_web_page_preview: true }),
    cache: "no-store",
  });
  const j = (await res.json()) as { ok: boolean; description?: string };
  if (!j.ok) throw new Error(`Telegram: ${j.description}`);
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
