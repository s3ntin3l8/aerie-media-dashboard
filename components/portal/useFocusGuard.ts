"use client";
// ============================================================
// AERIE — a hidden app never keeps the focus
// ------------------------------------------------------------
// `display: none` and `inert` don't stop a page in a cross-origin frame from
// calling focus(). Frames loaded in advance are denied that by their `allow`
// attribute, but not every browser knows the policy, and a kept app that was
// opened before has no such restriction. So: when a frame inside
// [data-app-hidden] holds the focus, give it back to where it was.
// When the focus moves from one frame to another the page gets no event, hence
// the timer beside the `blur` listener.
// ============================================================
import { useEffect, useRef } from "react";

export const FOCUS_CHECK_MS = 200;

const inHiddenApp = (el: Element) => el.closest("[data-app-hidden]") !== null;

/** `watch`: there is a hidden app. */
export function useFocusGuard(watch: boolean): void {
  /** where the focus was last seen outside the hidden apps */
  const last = useRef<Element | null>(null);

  useEffect(() => {
    if (!watch) return;
    const stolen = (el: Element | null): el is HTMLIFrameElement =>
      el instanceof HTMLIFrameElement && inHiddenApp(el);
    const note = () => {
      if (!stolen(document.activeElement)) last.current = document.activeElement;
    };
    const check = () => {
      const el = document.activeElement;
      if (!stolen(el)) return note();
      const back = last.current;
      if (back instanceof HTMLElement && back !== document.body && back.isConnected && !inHiddenApp(back)) {
        back.focus({ preventScroll: true });
      }
      // Nowhere to return to, or it wouldn't take it.
      if (document.activeElement === el) el.blur();
    };
    // `activeElement` names the frame only after the window has blurred.
    let soon: ReturnType<typeof setTimeout>;
    const onBlur = () => {
      soon = setTimeout(check, 0);
    };
    check();
    document.addEventListener("focusin", note);
    window.addEventListener("blur", onBlur);
    const timer = setInterval(check, FOCUS_CHECK_MS);
    return () => {
      document.removeEventListener("focusin", note);
      window.removeEventListener("blur", onBlur);
      clearTimeout(soon);
      clearInterval(timer);
    };
  }, [watch]);
}
