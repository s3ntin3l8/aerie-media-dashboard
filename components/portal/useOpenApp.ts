"use client";
// ============================================================
// AERIE — opening an app or a title so that there is a way back
// ============================================================
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  appHref,
  forgetOrigin,
  originFor,
  pageName,
  rememberOrigin,
  rememberTitleOrigin,
  subscribeOrigins,
  titleOriginFor,
  type Origin,
} from "@/lib/embed/origin";
import { serviceIdFromPath } from "@/lib/embed/keepAlive";

const here = (label?: string): Origin => {
  const { pathname, search } = window.location;
  return { href: pathname + search, label: label ?? pageName(pathname) };
};

/** A click the browser keeps on this page: not one that opens a new tab. */
export const isPlainClick = (e: React.MouseEvent): boolean =>
  !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/** Remember the current address before leaving for an app. */
export const rememberApp = (id: string, label?: string): void => rememberOrigin(id, here(label));

/** Remember the current address before leaving for a title's page. */
export function rememberTitle(path: string): void {
  if (window.location.pathname !== path) rememberTitleOrigin(path, here());
}

/** Picking an app in the rail or a menu: no way back. Picking the one already open switches nothing. */
export function switchedTo(id: string): void {
  if (serviceIdFromPath(window.location.pathname) !== id) forgetOrigin(id);
}

export function useOpenApp(): (id: string, how?: { at?: string; label?: string }) => void {
  const router = useRouter();
  return useCallback(
    (id, { at, label } = {}) => {
      rememberApp(id, label);
      router.push(appHref(id, at));
    },
    [router],
  );
}

// A string, so that an unchanged answer doesn't render again. The server knows none.
function useStored(read: () => Origin | null): Origin | null {
  const text = useSyncExternalStore(subscribeOrigins, () => JSON.stringify(read()), () => "null");
  return useMemo(() => JSON.parse(text) as Origin | null, [text]);
}

export const useAppOrigin = (id: string): Origin | null => useStored(() => originFor(id));
export const useTitleOrigin = (path: string): Origin | null => useStored(() => titleOriginFor(path));
