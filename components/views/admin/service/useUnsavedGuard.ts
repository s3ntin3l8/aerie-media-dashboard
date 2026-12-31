"use client";
// ============================================================
// Asks before unsaved changes are lost: a click on any link inside Aerie (rail, bars, phone
// navigation, the back link) and closing or reloading the tab. The App Router has no event
// for leaving a page, so links are caught before they are handled.
// ============================================================
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

interface Held {
  link: HTMLAnchorElement;
  href: string;
}

/** Where this click would take the page, if it would leave it. */
function leaving(e: MouseEvent): Held | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
  if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return null;
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  if (url.pathname === window.location.pathname && url.search === window.location.search) return null;
  return { link, href: url.pathname + url.search + url.hash };
}

export function useUnsavedGuard(dirty: boolean) {
  const router = useRouter();
  const [held, setHeld] = useState<Held | null>(null);
  const letThrough = useRef(false);

  useEffect(() => {
    if (!dirty) return;
    const onClick = (e: MouseEvent) => {
      if (letThrough.current) return;
      const to = leaving(e);
      if (!to) return;
      e.preventDefault();
      // Also keeps the link's own handlers (closing a sheet, say) from running.
      e.stopPropagation();
      setHeld(to);
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [dirty]);

  const stay = useCallback(() => setHeld(null), []);
  const leave = () => {
    if (!held) return;
    setHeld(null);
    // Click the same link again, so whatever it does besides navigating still happens.
    if (!held.link.isConnected) return router.push(held.href);
    letThrough.current = true;
    held.link.click();
    letThrough.current = false;
  };

  return { asking: held !== null, stay, leave };
}
