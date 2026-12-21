import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import Logout from "@/components/Logout";
import { daysLeft } from "@/lib/members";
import { COOKIE, authEnabled, decodeSession } from "@/lib/session";
import "./globals.css";

export const metadata: Metadata = {
  title: "Üst Akıl",
  description: "Üst Akıl: günün istatistik tabanlı maç önerileri. Bahis değil, eğlence.",
  applicationName: "Üst Akıl",
  appleWebApp: { title: "Üst Akıl", capable: true, statusBarStyle: "black-translucent" },
};

export const viewport = { themeColor: "#0f1411" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies(); // her istekte okunur: sayfalar oturuma göre çizilir
  const gate = authEnabled();
  const s = gate ? decodeSession(jar.get(COOKIE)?.value) : null;
  const admin = !gate || s?.r === "a";
  const left = s?.r === "m" && s.e ? daysLeft(s.e) : null;
  return (
    <html lang="tr">
      <body>
        <header className="topbar">
          <div className="wrap topbar-inner">
            <Link href="/" className="brand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.svg" alt="" width={32} height={32} className="logo" /> <span className="brand-name">Üst Akıl</span>
            </Link>
            {(!gate || s) && (
              <nav>
                <Link href="/">Futbol</Link>
                <Link href="/canli">Canlı</Link>
                <Link href="/nba">NBA</Link>
                <Link href="/karne">Karne</Link>
                {admin && <Link href="/kasa">Kasa</Link>}
                {gate && admin && <Link href="/admin">Üyeler</Link>}
                {s && <Logout />}
              </nav>
            )}
          </div>
        </header>
        <main className="wrap">{children}</main>
        <footer className="wrap foot">
          {left != null && left > 0 && <div className="foot-member">Üyeliğin {left} gün sonra bitiyor</div>}
          Keyif için. Bahis tavsiyesi değildir.{admin && <> · <Link href="/istatistik">Kendi skor tahminlerim</Link></>}
        </footer>
      </body>
    </html>
  );
}
