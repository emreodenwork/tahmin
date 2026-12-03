// football-data.org hız sınırı yönetimi.
// Her yanıttaki başlıkları okur:
//   X-Requests-Available-Minute  bu dakika kalan istek sayısı
//   X-RequestCounter-Reset       sayaç sıfırlanana kadar kalan saniye
// İstekleri sıraya koyar, kota bitince sıfırlanmayı bekler, 429 gelirse bir kez yeniden dener.
// Sunucusuz ortamda en fazla MAX_WAIT_MS beklenir (API rotalarında maxDuration = 60 sn).

const MAX_WAIT_MS = 55_000;

let available = Infinity;
let resetAt = 0;
let chain: Promise<unknown> = Promise.resolve();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class RateLimitError extends Error {
  retryInSec: number;
  constructor(retryInSec: number) {
    super(`football-data.org istek sınırı doldu, ${retryInSec} sn sonra tekrar dene`);
    this.retryInSec = retryInSec;
  }
}

function readHeaders(res: Response) {
  // Next.js önbelleğinden gelen eski yanıtların başlıkları güncel kotayı göstermez
  const date = Date.parse(res.headers.get("date") ?? "");
  if (!isNaN(date) && Date.now() - date > 10_000) return;
  const avail = res.headers.get("x-requests-available-minute");
  const reset = res.headers.get("x-requestcounter-reset");
  if (avail != null && !isNaN(Number(avail))) available = Number(avail);
  if (reset != null && !isNaN(Number(reset))) resetAt = Date.now() + Number(reset) * 1000;
}

async function waitForQuota() {
  if (available > 0 || Date.now() >= resetAt) return;
  const wait = resetAt - Date.now();
  if (wait > MAX_WAIT_MS) throw new RateLimitError(Math.ceil(wait / 1000));
  await sleep(wait + 250);
  available = Infinity;
}

async function run(doFetch: () => Promise<Response>): Promise<Response> {
  await waitForQuota();
  let res = await doFetch();
  readHeaders(res);
  if (res.status === 429) {
    available = 0;
    const reset = Number(res.headers.get("x-requestcounter-reset") ?? 60);
    resetAt = Date.now() + reset * 1000;
    await waitForQuota();
    res = await doFetch();
    readHeaders(res);
  }
  return res;
}

/** İstekleri tek sırada çalıştırır, böylece aynı anda gelen istekler kotayı aşmaz */
export function limitedFetch(doFetch: () => Promise<Response>): Promise<Response> {
  const p = chain.then(() => run(doFetch));
  chain = p.catch(() => undefined);
  return p;
}
