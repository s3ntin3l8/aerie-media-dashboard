import type { MetadataRoute } from "next";

// PWA web app manifest. Next.js serves this at /manifest.webmanifest and
// auto-injects <link rel="manifest">. Colors are the locked dark-theme
// tokens from styles/colors_and_type.css (--background #0b1326).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AERIE — Media Command Center",
    short_name: "AERIE",
    description: "Private media portal — every service, one vantage point.",
    id: "/",
    // The marker tells a launch from the home screen apart from a link to "/", so that only a
    // launch returns to the last page (components/offline/OfflineSupport.tsx).
    start_url: "/?launch=home",
    scope: "/",
    lang: "en",
    dir: "ltr",
    categories: ["entertainment", "productivity", "utilities"],
    display: "standalone",
    orientation: "any",
    background_color: "#0b1326",
    theme_color: "#0b1326",
    icons: [
      { src: "/icon.svg", type: "image/svg+xml", sizes: "any" },
      { src: "/icon-192.png", type: "image/png", sizes: "192x192", purpose: "any" },
      { src: "/icon-512.png", type: "image/png", sizes: "512x512", purpose: "any" },
      { src: "/icon-maskable.png", type: "image/png", sizes: "512x512", purpose: "maskable" },
    ],
    // Richer install dialog on Android / desktop Chrome. Captured from the demo instance
    // (`make screenshots`, which copies them from docs/screenshots), so they only ever show fake data. Served from public/ and
    // exempted in proxy.ts via the /pwa/ prefix.
    screenshots: [
      { src: "/pwa/screenshots/discover-dark-desktop.png", type: "image/png", sizes: "2880x1800", form_factor: "wide", label: "Discover: search, your requests and what is new" },
      { src: "/pwa/screenshots/system-dark-desktop.png", type: "image/png", sizes: "2880x1800", form_factor: "wide", label: "System: every service at a glance" },
      { src: "/pwa/screenshots/discover-dark-mobile.png", type: "image/png", sizes: "780x1688", form_factor: "narrow", label: "Discover on mobile" },
      { src: "/pwa/screenshots/streams-dark-mobile.png", type: "image/png", sizes: "780x1688", form_factor: "narrow", label: "Streams on mobile" },
    ],
    // Long-press / right-click shortcuts on the installed icon. Targets are
    // in-scope authenticated portal routes; an unauthenticated tap is handled
    // by proxy.ts (redirect to /login). The manifest is the same for everyone, so pages
    // only some people can open (Services, Streams, Admin) are left out. No icons (valid per spec;
    // install UIs fall back to the app icon).
    shortcuts: [
      { name: "Requests", short_name: "Requests", url: "/requests" },
    ],
  };
}
