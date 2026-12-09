import type { Metadata, Viewport } from "next";
import "./globals.css";
import { getLang } from "@/lib/i18n/server";
import { I18nProvider } from "@/components/I18n";
import { APP_FONTS_CSS } from "@/lib/fonts";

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
        {/* the fonts from this site (speed step 1: no Google connections; scripts/fonts-selfhost.mjs) */}
        <link rel="stylesheet" href={APP_FONTS_CSS} />
      </head>
      <body><I18nProvider lang={lang}>{children}</I18nProvider></body>
    </html>
  );
}
