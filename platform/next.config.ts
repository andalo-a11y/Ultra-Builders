import type { NextConfig } from "next";

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self)" },
];
// No page may be shown inside a frame (DENY), except the assistant panel inside our own Project Hub (SAMEORIGIN,
// matching frame-ancestors 'self' in src/lib/csp.ts for that one path).
const FRAMEABLE = "/assistant/embed";

const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/:path((?!assistant/embed$).*)", headers: [{ key: "X-Frame-Options", value: "DENY" }] },
      { source: FRAMEABLE, headers: [{ key: "X-Frame-Options", value: "SAMEORIGIN" }] },
    ];
  },
};

export default config;
