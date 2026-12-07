import type { Metadata, Viewport } from "next";
import "./globals.css";
import { getLang } from "@/lib/i18n/server";
import { I18nProvider } from "@/components/I18n";

export const metadata: Metadata = {
  title: { default: "Ultra Builders", template: "%s · Ultra Builders" },
  description: "Projects, punch lists and client updates for builders — simple enough to use without training.",
  appleWebApp: { capable: true, title: "Ultra Builders", statusBarStyle: "black-translucent" },
  icons: { apple: "/apple-touch-icon.png" },
};
// Every page is rendered per request so it can carry that request's CSP nonce.
export const dynamic = "force-dynamic";
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1b1a1d", viewportFit: "cover" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();   // the person's language (account menu switch); every screen reads it
  return (
    <html lang={lang} data-skin="glass">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@87,500;87,600;87,700&family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap" />
      </head>
      <body><I18nProvider lang={lang}>{children}</I18nProvider></body>
    </html>
  );
}
