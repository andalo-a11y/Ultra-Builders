// Service worker: shows the 5:30 pm clock-out reminder (migration 0010) and opens the Time page when tapped.
// It does nothing else: no caching, no offline copies, no background tracking.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { /* not ours */ }
  const title = typeof d.title === "string" ? d.title.slice(0, 80) : "Ultra Builders";
  e.waitUntil(self.registration.showNotification(title, {
    body: typeof d.body === "string" ? d.body.slice(0, 200) : "",
    tag: typeof d.tag === "string" ? d.tag : "clock-out",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    data: { url: "/time" },          // always our own Time page, whatever the message says
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL("/time", self.location.origin).href;
  e.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of tabs) if (new URL(c.url).origin === self.location.origin) { await c.focus(); return c.navigate(url); }
    return self.clients.openWindow(url);
  })());
});
