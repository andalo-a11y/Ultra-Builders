// Service worker: shows the clock-in / clock-out reminders (migrations 0010, 0028) and new-message notifications
// (0029), and opens our own page when one is tapped: the chat for a message, the Time page for everything else.
// It does nothing else: no caching, no offline copies, no background tracking.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Only ever a path on this site: /messages/<chat id> (checked to be an id), /hub/estimate?id=<estimate id> (an AI
// takeoff is done, 0044), or /time. Never a URL from the message.
const pathFor = (d) => (d && d.kind === "msg" ? (typeof d.c === "string" && UUID.test(d.c) ? "/messages/" + d.c : "/messages")
  : d && d.kind === "takeoff" ? (typeof d.k === "string" && UUID.test(d.k) ? "/hub/estimate?id=" + d.k : "/hub/estimate?view=takeoff") : "/time");

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { /* not ours */ }
  const title = typeof d.title === "string" ? d.title.slice(0, 80) : "Ultra Builders";
  e.waitUntil(self.registration.showNotification(title, {
    body: typeof d.body === "string" ? d.body.slice(0, 200) : "",
    tag: typeof d.tag === "string" ? d.tag.slice(0, 64) : "clock-out",
    renotify: d.kind === "msg" || d.kind === "takeoff",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    data: { path: pathFor(d) },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const p = e.notification.data && typeof e.notification.data.path === "string" && /^\/(time|messages(\/[0-9a-f-]{36})?|hub\/estimate\?(id=[0-9a-f-]{36}|view=takeoff))$/i.test(e.notification.data.path)
    ? e.notification.data.path : "/time";
  const url = new URL(p, self.location.origin).href;
  e.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of tabs) if (new URL(c.url).origin === self.location.origin) { await c.focus(); return c.navigate(url); }
    return self.clients.openWindow(url);
  })());
});
