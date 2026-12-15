import type { NextConfig } from "next";

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self)" },
];
// No page may be shown inside a frame (DENY), except the assistant panel and the time clock inside our own Project Hub
// (SAMEORIGIN, matching frame-ancestors 'self' in src/lib/csp.ts FRAMEABLE_PATHS for those two paths).
const FRAMEABLE = ["/assistant/embed", "/clock/embed"];

const config: NextConfig = {
  poweredByHeader: false,
  // Browser code gets src/lib/i18n/dicts.client.ts instead of dicts.ts: the word lists come as their own file
  // (/i18n/<lang>.<hash>.js, loaded by the root layout), not inside every page's code (speed, 2026-12-15).
  webpack(cfg, { isServer, webpack }) {
    if (!isServer) {
      cfg.plugins.push(new webpack.NormalModuleReplacementPlugin(/^\.\/dicts$/, (r: { context?: string; request: string }) => {
        if (r.context && /[\\/]lib[\\/]i18n$/.test(r.context)) r.request = "./dicts.client";
      }));
    }
    return cfg;
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/:path((?!assistant/embed$|clock/embed$).*)", headers: [{ key: "X-Frame-Options", value: "DENY" }] },
      ...FRAMEABLE.map((source) => ({ source, headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }] })),
      // Speed step 1 (owner OK 2026-12-09): pictures and fonts named by their content never change, so browsers keep
      // them a year; the two fixed names (the old wallpaper address the Hub page still names, the tab icon) a week.
      // Netlify serves these files itself: scripts/deploy.sh writes the same rules into its _headers file.
      { source: "/wallpapers/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/fonts/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/glass-wallpaper.jpg", headers: [{ key: "Cache-Control", value: "public, max-age=604800" }] },
      { source: "/favicon.ico", headers: [{ key: "Cache-Control", value: "public, max-age=604800" }] },
    ];
  },
};

export default config;
