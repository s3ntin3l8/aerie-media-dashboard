// AERIE service worker: installability and notifications, no offline caching.
// The fetch handler satisfies the browser's "installable PWA" check. Requests
// pass straight through to the network; a live-data dashboard behind auth is
// intentionally not cached.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {
  // Intentionally empty: defer to the network for every request.
});

// ── Notifications ───────────────────────────────────────────
// The payload is { title, body, kind, url } (lib/notifications/push.ts). Only a path inside Aerie
// is ever opened; this repeats lib/notifications/path.ts, which a service worker can't import.
function appPath(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || /[\\\p{Cc}]/u.test(value)) return "/";
  return new URL(value, self.location.origin).origin === self.location.origin ? value : "/";
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data.json() || {};
  } catch {
    // Still shown below: a push that shows nothing costs the subscription in some browsers.
  }
  const text = (value) => (typeof value === "string" ? value : "");
  event.waitUntil(
    self.registration.showNotification(text(data.title) || "Aerie", {
      body: text(data.body),
      icon: "/icon-192.png",
      data: { kind: text(data.kind), url: appPath(data.url) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(appPath(event.notification.data?.url), self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).filter(
        (client) => new URL(client.url).origin === self.location.origin,
      );
      // The window already there, else the first one.
      const target = windows.find((client) => client.url === url) || windows[0];
      if (!target) return self.clients.openWindow(url);
      try {
        const focused = await target.focus();
        if (target.url !== url) await (focused || target).navigate(url);
      } catch {
        // A window this worker doesn't control can't be navigated.
        await self.clients.openWindow(url);
      }
    })(),
  );
});
