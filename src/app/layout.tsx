import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tahmin",
  description: "Keyiflik futbol skor tahmini. Bahis değil, eğlence.",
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
              <Link href="/">Maçlar</Link>
              <Link href="/istatistik">İstatistiklerim</Link>
            </nav>
          </div>
        </header>
        <main className="wrap">{children}</main>
        <footer className="wrap foot">Keyif için. Bahis yok, para yok, sadece tahmin.</footer>
      </body>
    </html>
  );
}
