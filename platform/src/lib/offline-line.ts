// Speed step 2 (owner OK 2026-12-11, docs/plans/offline-and-local-copy.md): money pages always save live, never
// offline. The money pages outside the Hub page (Unpaid Bills, Estimate / Takeoff, Cost Book) show this line while
// the device has no connection, so nobody types into a screen that can't save. Nothing is kept on the device.
// Built with textContent only (security scan check 11). No motion: it appears and goes (docs/design/MOTION.md, a
// status that changes many times a day).
import { t, type Lang } from "@/lib/i18n";

// Leads (/hub/leads, owner OK 2026-12-14) save live too: the same line with its own words (state "live").
export type OfflineKind = "money" | "leads";
export function offlineLineJs(lang: Lang, kind: OfflineKind = "money") {
  const msg = JSON.stringify(t(lang, kind === "leads" ? "hub.offline.leads" : "hub.offline.money")).replace(/</g, "\\u003c");
  const state = kind === "leads" ? "live" : "money";
  return `(function(){var el=null;function paint(){var off=navigator.onLine===false;if(!off){if(el)el.hidden=true;return;}
if(!el){el=document.createElement("div");el.id="ub-net";el.setAttribute("role","status");el.setAttribute("aria-live","polite");el.setAttribute("data-state",${JSON.stringify(state)});
el.style.cssText="position:fixed;left:50%;transform:translateX(-50%);bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:60;max-width:calc(100vw - 24px);box-sizing:border-box;padding:9px 16px;border-radius:999px;background:rgba(20,19,21,.95);color:#fff;border:1px solid #f0b64a;font:500 13.5px system-ui,sans-serif;text-align:center;pointer-events:none";
el.textContent=${msg};document.body.appendChild(el);}el.hidden=false;}
addEventListener("online",paint);addEventListener("offline",paint);if(document.body)paint();else addEventListener("DOMContentLoaded",paint);})();`;
}

// the line added at the end of a money page
export function withOfflineLine(html: string, nonce: string, lang: Lang, kind: OfflineKind = "money") {
  const tag = `<script nonce="${nonce}">${offlineLineJs(lang, kind)}</script>`;
  return html.includes("</body>") ? html.replace("</body>", () => `${tag}</body>`) : html + tag;
}
