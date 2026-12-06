import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Üst Akıl",
  description: "Üst Akıl: günün istatistik tabanlı maç önerileri. Bahis değil, eğlence.",
  applicationName: "Üst Akıl",
  appleWebApp: { title: "Üst Akıl", capable: true, statusBarStyle: "black-translucent" },
};

export const viewport = { themeColor: "#0f1411" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr">
      <body>
        <header className="topbar">
          <div className="wrap topbar-inner">
            <Link href="/" className="brand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.svg" alt="" width={32} height={32} className="logo" /> Üst Akıl
            </Link>
            <nav>
              <Link href="/">Öneriler</Link>
              <Link href="/canli">Canlı</Link>
              <Link href="/karne">Karne</Link>
              <Link href="/kasa">Kasa</Link>
            </nav>
          </div>
        </header>
        <main className="wrap">{children}</main>
        <footer className="wrap foot">
          Keyif için. Bahis tavsiyesi değildir. · <Link href="/istatistik">Kendi skor tahminlerim</Link>
        </footer>
      </body>
    </html>
  );
}
