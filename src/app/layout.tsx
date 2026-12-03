import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tahmin",
  description: "Günün istatistik tabanlı maç önerileri. Bahis değil, eğlence.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr">
      <body>
        <header className="topbar">
          <div className="wrap topbar-inner">
            <Link href="/" className="brand">
              <span className="ball" aria-hidden>⚽</span> Tahmin
            </Link>
            <nav>
              <Link href="/">Öneriler</Link>
              <Link href="/maclar">Maçlar</Link>
              <Link href="/karne">Karne</Link>
              <Link href="/kasa">Kasa</Link>
            </nav>
          </div>
        </header>
        <main className="wrap">{children}</main>
        <footer className="wrap foot">
          Keyif için. Gerçek para yok, sadece tahmin. · <Link href="/istatistik">Kendi skor tahminlerim</Link>
        </footer>
      </body>
    </html>
  );
}
