import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Ultra Builders", template: "%s · Ultra Builders" },
  description: "Projects, punch lists and client updates for builders — simple enough to use without training.",
};
// Every page is rendered per request so it can carry that request's CSP nonce.
export const dynamic = "force-dynamic";
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#1f6feb" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
