"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useUnread } from "@/components/Nav";

// The one menu on the website's pages is server-built HTML (src/hub/sitemenu.ts, drawn by src/app/(app)/layout.tsx).
// Moving between website pages doesn't reload it, so this keeps it current: the selected entry follows the address,
// and the Messages number follows the same live poll the old website menu had (msg_unread, 0029). DOM only, no HTML.
const on = (path: string, href: string) => !href.includes("#") && !href.includes("?") && href !== "/hub" && (path === href || path.startsWith(href + "/"));
export default function OneMenu({ msgCompanies }: { msgCompanies: string[] }) {
  const path = usePathname();
  const unread = useUnread(msgCompanies);
  const polled = useRef(false);   // the server drew the number; 0 before the first poll answers isn't news
  useEffect(() => {
    document.querySelectorAll<HTMLAnchorElement>("#ubm a.ubm-a").forEach((a) => {
      const cur = on(path, a.getAttribute("href") ?? "");
      if (cur) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }, [path]);
  useEffect(() => {
    if (!msgCompanies.length || (!polled.current && !unread)) return;
    polled.current = true;
    const txt = unread > 99 ? "99+" : String(unread);
    for (const host of [document.getElementById("ubm-messages"), document.querySelector<HTMLElement>("#ubm .ubm-more")]) {
      if (!host) continue;
      let n = host.querySelector<HTMLElement>(".ubm-n");
      if (!unread) { n?.remove(); continue; }
      if (!n) { n = document.createElement("span"); n.className = "ubm-n"; n.setAttribute("aria-hidden", "true"); host.appendChild(n); }
      n.textContent = txt;
    }
  }, [unread, msgCompanies.length]);
  return null;
}
