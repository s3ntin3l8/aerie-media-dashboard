"use client";
// ============================================================
// AERIE — the apps panel and the phone's back gesture
// ------------------------------------------------------------
// On a phone the open sheet owns one history entry, so "back" closes it
// before it leaves the app. Every other way of closing takes that entry
// out again, and switching apps replaces the app's entry, so no press of
// "back" is ever wasted.
// ============================================================
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { serviceIdFromPath } from "@/lib/embed/keepAlive";

/** Far longer than a "back" takes to arrive. */
const NO_POP_MS = 1000;

/** Goes back through history until the address is no longer an app's. */
function backToPage() {
  const onPop = () => {
    if (serviceIdFromPath(window.location.pathname)) window.history.back();
    else window.removeEventListener("popstate", onPop);
  };
  window.addEventListener("popstate", onPop);
  window.history.back();
}

export function useAppsSheet(pathname: string, phone: boolean) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  /** Whether the sheet's own history entry is the current one. */
  const pushed = useRef(false);
  /** What to do once that entry is gone; set while a close is under way. */
  const after = useRef<(() => void) | null>(null);
  /** Whether a page that isn't an app was shown, so there is one to go back to. */
  const seenPage = useRef(false);
  const appId = serviceIdFromPath(pathname);

  useEffect(() => {
    if (!appId) seenPage.current = true;
  }, [appId, pathname]);

  useEffect(() => {
    const onPop = () => {
      if (!pushed.current) return;
      pushed.current = false;
      setOpen(false);
      const next = after.current;
      after.current = null;
      // After Next has restored the entry: a navigation started before that is dropped.
      if (next) setTimeout(next, 0);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const show = () => {
    if (open) return;
    if (phone) {
      window.history.pushState({ aerieSheet: true }, "");
      pushed.current = true;
    }
    setOpen(true);
  };

  const close = useCallback((then?: () => void) => {
    if (!pushed.current) {
      setOpen(false);
      then?.();
      return;
    }
    // A second close while the first is under way would leave the page.
    if (after.current) return;
    const pending = then ?? (() => {});
    after.current = pending;
    window.history.back();
    // No popstate (something else took the entry): close anyway, or no later close would work.
    setTimeout(() => {
      if (after.current !== pending) return;
      pushed.current = false;
      after.current = null;
      setOpen(false);
    }, NO_POP_MS);
  }, []);

  // Widened to desktop with the sheet open: its entry goes, and the sheet with it.
  useEffect(() => {
    if (!phone && pushed.current) close();
  }, [phone, close]);

  const openApp = (id: string) => {
    if (id === appId) return close();
    const href = `/s/${encodeURIComponent(id)}`;
    if (appId) return close(() => router.replace(href));
    // From a page: the sheet's entry becomes the app's.
    pushed.current = false;
    setOpen(false);
    router.replace(href);
  };

  const leave = () => close(() => (seenPage.current ? backToPage() : router.replace("/")));

  return { open, show, close: () => close(), openApp, leave };
}
