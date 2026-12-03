# Tahmin

Keyiflik futbol skor tahmini uygulaması. Bahis yok, giriş yok; tahminler tarayıcında saklanır.

## Özellikler

- **Öneriler (ana sayfa):** Günün tüm maçlarını tarar, iki takımın son 5 maçına bakar ve Top 10 öneriyi sıralar.
  - *Bol gol* sıralaması: 2.5 üst oranı (%50), karşılıklı gol oranı (%25), maç başı gol ortalaması (%25).
  - *Tüm kurallar*: 2.5 üst, 1.5 üst, 2.5 alt, KG var, ev sahibi / deplasman formu. Her kural gerekçesini ve sayılarını gösterir;
    maç bitince tutup tutmadığı işaretlenir. Kurallar `src/lib/rules.ts` içinde, yeni kural eklemek kolay.

- Günlük maç listesi (Dün / Bugün / Yarın, takvimden gün seçme, takım/lig arama)
- Her maça skor tahmini; maç başlayınca tahmin kilitlenir
- Canlı skorlar: canlı maç varken liste 30 sn'de bir, detay sayfası 30 sn'de bir yenilenir
- Maç bitince otomatik puanlama: tam skor **3**, doğru sonuç **1** puan
- Maç detayı: iki takımın aralarındaki maçlar, her takımın son 10 maçı, form (G/B/M),
  gol ortalamaları, gol yemediği maç, KG var, 2,5 üst karşılaştırması
- İstatistiklerim sayfası: toplam puan, tam skor sayısı, isabet oranı, geçmiş

## Kurulum

```bash
npm install
cp .env.example .env.local   # anahtarları doldur
npm run dev                  # http://localhost:3000
```

Anahtar girmezsen uygulama örnek (demo) veriyle açılır.

## Veri kaynakları

| Kaynak | Ücretsiz paket | Kapsam | Anahtar |
|---|---|---|---|
| [football-data.org](https://www.football-data.org/client/register) | 10 istek/dk | Büyük 5 lig, Şampiyonlar Ligi, Dünya Kupası, EURO vb. 12 müsabaka (Süper Lig yok) | `FOOTBALL_DATA_KEY` |
| [API-Football](https://dashboard.api-football.com/register) | Günde 100 istek | 1.200+ lig, Süper Lig dahil | `API_FOOTBALL_KEY` |
| [TheSportsDB](https://www.thesportsdb.com) | Anahtarsız | Süper Lig dahil, gönüllü verisi; takım başına son 5 maç | `THESPORTSDB_ENABLED=1` |

Birden fazla kaynak açıksa aynı maç bir kez gösterilir (öncelik: football-data.org, API-Football, TheSportsDB).
Tüm istekler sunucuda önbelleğe alınır, böylece ücretsiz limitlere takılmazsın. football-data.org için
yanıt başlıkları (`X-Requests-Available-Minute`, `X-RequestCounter-Reset`) okunur; kota bitince istekler
sıfırlanmayı bekler, 429 gelirse bir kez yeniden denenir.

Not: API-Football'ın ücretsiz paketinin güncel sezonu kapsayıp kapsamadığını anahtarla denemek gerekiyor.
Kapsamıyorsa maç detayında bunu belirten bir not çıkar.

## Yapı

- `src/lib/providers/` her veri kaynağı için ayrı bağdaştırıcı (yeni kaynak eklemek kolay)
- `src/lib/matches.ts` kaynakları birleştirir
- `src/app/api/matches` günlük liste, `src/app/api/match/[id]` maç detayı
- `src/lib/predictions.ts` tahminlerin tarayıcıda saklanması
