// AERIE service worker: offline fallback and notifications.
//
// ── Stored files ────────────────────────────────────────────
// Only build assets (/_next/static/, named by their content), the app icons and the one offline
// page. Never /api/*, never a page or an RSC response: those hold personal data.
// The worker's address carries the build (/sw.js?v=…, lib/offline/swUrl.ts): a new version installs
// a new worker with a cache of its own and deletes the older ones. Without a build (`next dev`)
// nothing is stored.
const BUILD = new URL(self.location.href || self.location.origin).searchParams.get("v");
const CACHE = BUILD ? `aerie-static-${BUILD}` : null;
const OFFLINE = "/offline.html";
const ICONS = ["/icon.svg", "/icon-192.png", "/icon-512.png", "/icon-maskable.png"];
// What a proxy answers with when Aerie itself is down.
const DOWN = [502, 503, 504];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  if (CACHE) {
    event.waitUntil(
      self.caches.open(CACHE).then((cache) => cache.addAll([OFFLINE, ...ICONS].map((path) => new Request(path, { cache: "reload" })))),
    );
  }
});

self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      if (self.caches) {
        const old = (await self.caches.keys()).filter((key) => key.startsWith("aerie-") && key !== CACHE);
        await Promise.all(old.map((key) => self.caches.delete(key)));
      }
      await self.clients.claim();
    })(),
  ),
);

async function offlinePage(request) {
  const stored = await (await self.caches.open(CACHE)).match(OFFLINE);
  try {
    const response = await fetch(request);
    return stored && DOWN.includes(response.status) ? stored : response;
  } catch (error) {
    if (stored) return stored;
    throw error;
  }
}

async function store(cache, request) {
  const response = await fetch(request);
  if (response.status === 200) await cache.put(request, response.clone()).catch(() => {});
  return response;
}

async function cacheFirst(request) {
  const cache = await self.caches.open(CACHE);
  return (await cache.match(request)) || store(cache, request);
}

async function networkFirst(request) {
  const cache = await self.caches.open(CACHE);
  try {
    return await store(cache, request);
  } catch (error) {
    const stored = await cache.match(request);
    if (stored) return stored;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (!CACHE || !request || request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // A page: always from the network and never stored; the offline page when that fails.
  if (request.mode === "navigate") event.respondWith(offlinePage(request));
  else if (url.pathname.startsWith("/_next/static/")) event.respondWith(cacheFirst(request));
  else if (ICONS.includes(url.pathname)) event.respondWith(networkFirst(request));
  // Everything else (the API, RSC payloads, artwork) goes to the network untouched.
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
