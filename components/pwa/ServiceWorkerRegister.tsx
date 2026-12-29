"use client";

import { useEffect } from "react";
import { swUrl } from "@/lib/offline/swUrl";

// Registers the service worker (public/sw.js): installable, notifications, and the offline
// page. Renders nothing.
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register(swUrl(), { updateViaCache: "none" }).catch(() => {
      // Registration is best-effort; a failure must never break the app.
    });
  }, []);

  return null;
}
