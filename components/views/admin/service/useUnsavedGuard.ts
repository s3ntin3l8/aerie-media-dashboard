"use client";
// ============================================================
// Asks before unsaved changes are lost: links inside Aerie, the keyboard shortcuts and the
// command palette (lib/navGuard), Back, and closing or reloading the tab.
// The App Router has no event for leaving a page, so links are caught before they are
// handled, and Back is caught by an extra history entry that it takes away first.
// ============================================================
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { holdNavigation } from "@/lib/navGuard";

/** The link this click would leave the page by, if it would. */
function leavingBy(e: MouseEvent): HTMLAnchorElement | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
  if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return null;
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin) return null;
  if (url.pathname === window.location.pathname && url.search === window.location.search) return null;
  return link;
}

/** Our entry, on the same address. The router's own state goes along, so it stays on the page. */
const pushEntry = () => window.history.pushState({ ...window.history.state, aerieUnsaved: true }, "");

export function useUnsavedGuard(dirty: boolean) {
  const router = useRouter();
  const [held, setHeld] = useState<{ go: () => void } | null>(null);
  const letThrough = useRef(false);
  const isDirty = useRef(dirty);
  /** Whether our history entry is there. */
  const armed = useRef(false);
  /** Set while that entry is being taken away; history moves only later. */
  const popping = useRef(false);
  const queued = useRef<(() => void) | null>(null);

  const arm = useCallback(() => {
    if (armed.current || popping.current) return;
    // A page reloaded with changes still stands on the entry from before.
    if (!window.history.state?.aerieUnsaved) pushEntry();
    armed.current = true;
  }, []);

  /** Takes our entry away, then goes. A navigation started before that would be undone. */
  const go = useCallback((then?: () => void) => {
    if (then) queued.current = then;
    if (popping.current) return;
    if (armed.current) {
      armed.current = false;
      popping.current = true;
      window.history.back();
      return;
    }
    const next = queued.current;
    queued.current = null;
    next?.();
  }, []);

  useEffect(() => {
    const onPop = () => {
      if (popping.current) {
        popping.current = false;
        const next = queued.current;
        queued.current = null;
        // After Next has restored the entry.
        if (next) setTimeout(next, 0);
        else if (isDirty.current) arm();
        return;
      }
      // Something above our entry was closed (the phone's apps panel), or it was never there.
      if (!armed.current || window.history.state?.aerieUnsaved) return;
      armed.current = false;
      arm();
      setHeld({
        go: () => {
          const here = window.location.pathname;
          window.history.back();
          // Opened directly, there is nothing to go back to.
          setTimeout(() => window.location.pathname === here && router.push("/admin"), 500);
        },
      });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [arm, router]);

  useEffect(() => {
    isDirty.current = dirty;
    if (!dirty) {
      go();
      return;
    }
    arm();
    const onClick = (e: MouseEvent) => {
      if (letThrough.current) return;
      const link = leavingBy(e);
      if (!link) return;
      e.preventDefault();
      // Also keeps the link's own handlers (closing a sheet, say) from running.
      e.stopPropagation();
      const href = link.getAttribute("href") as string;
      setHeld({
        go: () => {
          // Click the same link again, so whatever it does besides navigating still happens.
          if (!link.isConnected) return router.push(href);
          letThrough.current = true;
          link.click();
          letThrough.current = false;
        },
      });
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const release = holdNavigation((next) => setHeld({ go: next }));
    window.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      release();
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [dirty, arm, go, router]);

  const stay = useCallback(() => setHeld(null), []);
  const leave = () => {
    if (!held) return;
    setHeld(null);
    go(held.go);
  };

  return { asking: held !== null, stay, leave, go };
}
