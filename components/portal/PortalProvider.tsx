"use client";
// ============================================================
// AERIE — portal UI state (theme, role-preview, command palette,
// keyboard shortcuts). Real role comes from auth later; the
// admin "preview as member" toggle flips it client-side.
// ============================================================
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { navigate } from "@/lib/navGuard";
import type { AppUser, Role, DashboardStore } from "@/lib/types";
import { atLeast, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import { applyTheme, type Theme } from "@/lib/theme";
import { clearMessages } from "@/components/portal/MessageProvider";
import { signOutAction, setFavoritesAction } from "@/app/(portal)/actions";
import { destinationsFor } from "@/lib/nav";
import { applyOrder } from "@/lib/favorites";
import { endSession, leaveDevice } from "@/lib/offline/signOut";
import { readRecentApps, rememberRecentApp } from "@/components/portal/recentApps";
import { releaseForeignPush, stopPushOnThisDevice } from "@/components/notifications/pushClient";
import { applyDismissal, useHeldDismissals, type DismissalChange } from "@/components/portal/heldDismissals";
import type { Dismissal } from "@/lib/dismissals";
import { sameAccess, ViewerAccessCtx, type ViewerAccess } from "@/components/portal/viewerAccess";

interface PortalState {
  theme: Theme;
  setTheme: (t: Theme) => void;
  toggleTheme: () => void;
  /** the signed-in user, with the role and levels of the newest server answer */
  user: AppUser;
  /** true when real OIDC is configured (vs. local-credentials mode) */
  oidc: boolean;
  /** real role of the signed-in user */
  realRole: Role;
  /** effective role after admin "preview as member" toggle */
  role: Role;
  toggleRole: () => void;
  /** effective section levels: the user's own, or a friend's while an admin previews as member.
   *  Display only — the server checks every route and action itself. */
  levels: Readonly<SectionLevels>;
  /** the problems on System this person put away, with what is still being saved */
  dismissed: readonly Dismissal[];
  /** shows a change at once; `settleDismissal` ends that, and keeps the change when it was saved */
  holdDismissal: (change: DismissalChange) => void;
  settleDismissal: (change: DismissalChange, saved: boolean) => void;
  /** the signed-in user's saved per-role dashboard layouts + mobile overlay (null when none stored).
   *  Seeded server-side so desktop Home and the mobile dashboard read one source. */
  initialDashboards: DashboardStore | null;
  /** pinned-favorite service ids (rail quick-launch) */
  favorites: string[];
  /** pin/unpin a service; persists to the DB optimistically */
  toggleFavorite: (id: string) => void;
  /** puts the pins named in `order` into that order; resolves false (and puts the old
   *  order back) when saving fails */
  reorderFavorites: (order: string[]) => Promise<boolean>;
  /** id of the most-recently-opened service (rail jump-back slot), or null */
  lastOpened: string | null;
  /** ids of the apps opened last, the newest first (the search menu) */
  recentApps: string[];
  /** ids of the app iframes EmbedHost holds right now (a phone holds one) */
  keptAliveIds: string[];
  /** EmbedHost writes what it holds here so the rail, status list and apps sheet can read it */
  setKeptAliveIds: React.Dispatch<React.SetStateAction<string[]>>;
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  /** true while any modal (service/request) is open — suppresses portal shortcuts */
  modalOpen: boolean;
  setModalOpen: (open: boolean) => void;
  signOut: () => void;
}

const Ctx = createContext<PortalState | null>(null);

export function usePortal(): PortalState {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePortal must be used within <PortalProvider>");
  return v;
}

export function PortalProvider({ user, previewLevels, oidc = false, favorites: initialFavorites = [], initialDashboards = null, dismissed: initialDismissed, children }: { user: AppUser; previewLevels?: SectionLevels; oidc?: boolean; favorites?: string[]; initialDashboards?: DashboardStore | null; dismissed?: readonly Dismissal[]; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  // The person's own role and levels: from the server render, then from every snapshot poll.
  const [access, setAccess] = useState<ViewerAccess>({ role: user.role, levels: user.levels, dismissed: initialDismissed });
  const [renderedUser, setRenderedUser] = useState(user);
  if (renderedUser !== user) {
    // The server rendered the layout again, so its answer is the newest.
    setRenderedUser(user);
    setAccess((prev) => ({ role: user.role, levels: user.levels, dismissed: initialDismissed ?? prev.dismissed }));
  }
  // An unchanged answer keeps the old object, so a poll doesn't re-render the whole shell.
  const reportAccess = useCallback(
    (sent: ViewerAccess) =>
      setAccess((prev) => {
        // Without the list it couldn't be read: what was dismissed stays so until it can.
        const kept = atLeast(sent.levels, "system", "write") ? prev.dismissed : undefined;
        const next = { ...sent, dismissed: sent.dismissed ?? kept };
        return sameAccess(prev, next) ? prev : next;
      }),
    [],
  );
  const { dismissed, hold: holdDismissal, letGo } = useHeldDismissals(access.dismissed);
  const settleDismissal = useCallback(
    (change: DismissalChange, saved: boolean) => {
      if (saved) setAccess((prev) => ({ ...prev, dismissed: applyDismissal(prev.dismissed ?? [], change) }));
      letGo(change);
    },
    [letGo],
  );
  const realRole = access.role;
  // One answer for every reader: `user.role` must never lag behind `realRole`.
  const currentUser = useMemo<AppUser>(() => ({ ...user, role: access.role, levels: access.levels }), [user, access]);
  // SSR-safe default; the persisted theme is adopted on mount (see effect below), so the first
  // client render matches the server and the Rail's theme toggle doesn't hydrate-mismatch (React
  // #418). The inline pre-paint script (app/layout.tsx) owns the real <html> class, so no flash.
  const [theme, setTheme] = useState<Theme>("dark");
  const [previewing, setPreviewing] = useState(false);
  // Losing the admin role ends the preview, so getting it back doesn't start in it.
  if (previewing && realRole !== "admin") setPreviewing(false);
  const role: Role = realRole === "admin" && !previewing ? "admin" : "user";
  const [favorites, setFavorites] = useState<string[]>(initialFavorites);
  // What the server holds, to go back to when a new order can't be saved.
  const savedFavorites = useRef(initialFavorites);
  // Null on the server + first client render (localStorage is client-only) so the Rail's jump-back
  // slot doesn't hydrate-mismatch; the stored value is adopted on mount (see effect below).
  const [lastOpened, setLastOpened] = useState<string | null>(null);
  const [recentApps, setRecentApps] = useState<string[]>([]);
  const [keptAliveIds, setKeptAliveIds] = useState<string[]>([]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  // Ref mirror so the (stable) keydown listener always sees the latest value.
  const modalOpenRef = useRef(false);
  useEffect(() => {
    modalOpenRef.current = modalOpen;
  }, [modalOpen]);

  // Adopt client-only persisted prefs (theme, last-opened service) AFTER mount. Reading them during
  // render would diverge from the server (which has no localStorage) and hydrate-mismatch the Rail
  // (React #418). The inline pre-paint script already applied the correct <html> class.
  useEffect(() => {
    try {
      const t = localStorage.getItem("aerie.theme");
      if (t === "dark" || t === "light") setTheme(t as Theme);
      // A page the browser rendered alone (a 404) never ran THEME_SCRIPT.
      applyTheme(t === "light" ? "light" : "dark");
      const svc = localStorage.getItem("aerie.lastService");
      if (svc) setLastOpened(svc);
      setRecentApps(readRecentApps());
    } catch {
      /* ignore */
    }
  }, []);

  // Keep <html class="dark">, the browser's colour + storage in sync with theme. Skip the first run: the inline script
  // owns the initial class and the persisted theme is adopted above, so syncing on mount would
  // flash the default "dark" before adoption. Sync only on subsequent user toggles.
  const themeApplied = useRef(false);
  useEffect(() => {
    if (!themeApplied.current) {
      themeApplied.current = true;
      return;
    }
    applyTheme(theme);
    try {
      localStorage.setItem("aerie.theme", theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  // Record the open whenever we land on a service page (/s/{id}). Navigating
  // away to Status/Requests intentionally leaves it set, so the rail keeps the
  // jump-back shortcut around.
  useEffect(() => {
    if (!pathname?.startsWith("/s/")) return;
    const id = pathname.slice(3).split("/")[0];
    if (!id) return;
    setLastOpened(id);
    setRecentApps(rememberRecentApp(id));
    try {
      localStorage.setItem("aerie.lastService", id);
    } catch {
      /* ignore */
    }
  }, [pathname]);

  const levels = realRole === "admin" && role === "user" ? (previewLevels ?? NO_LEVELS) : access.levels;
  // Same ref mirror for what the g-key shortcuts may open.
  const destinationsRef = useRef(destinationsFor(levels, role));
  useEffect(() => {
    destinationsRef.current = destinationsFor(levels, role);
  }, [levels, role]);
  const toggleTheme = () => setTheme((t) => (t === "dark" ? "light" : "dark"));
  // Only a real admin may preview the member experience; members can't elevate.
  const toggleRole = () => {
    if (realRole !== "admin") return;
    setPreviewing((p) => !p);
  };
  // A signed-out device gets no more notifications. Browsers without a service worker have none.
  // What the device keeps goes first, so neither waits for the other.
  const signOut = () => {
    clearMessages();
    leaveDevice();
    if (!("serviceWorker" in navigator)) void endSession(signOutAction);
    else void stopPushOnThisDevice().finally(() => endSession(signOutAction));
  };
  // And one left subscribed by someone else (their session ran out) is ended.
  useEffect(() => {
    void releaseForeignPush();
  }, [user.id]);
  // Optimistic: show the pins at once and persist the full array. If the save fails, go back to
  // what the server holds, unless something newer has happened since.
  const saveFavorites = async (next: string[]) => {
    setFavorites(next);
    try {
      await setFavoritesAction(next);
      savedFavorites.current = next;
      return true;
    } catch {
      setFavorites((current) => (current === next ? savedFavorites.current : current));
      return false;
    }
  };
  // Outside a state updater: a server action called during render is a React error.
  const toggleFavorite = (id: string) => {
    void saveFavorites(favorites.includes(id) ? favorites.filter((x) => x !== id) : [...favorites, id]);
  };
  const reorderFavorites = (order: string[]) => saveFavorites(applyOrder(favorites, order));

  // Keyboard shortcuts: ⌘K palette, ⌘D theme, g-then-key navigate, Esc close.
  useEffect(() => {
    let gPending = false;
    let gT: ReturnType<typeof setTimeout>;
    const onKey = (e: KeyboardEvent) => {
      // A modal owns the keyboard while open (it handles its own Escape).
      if (modalOpenRef.current) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() || "";
      // Anything that takes typed/arrow input owns the keyboard: text fields, <select> (type-ahead
      // letters), and contenteditable regions.
      const typing = tag === "input" || tag === "textarea" || tag === "select" || !!target?.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((p) => !p);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        toggleTheme();
        return;
      }
      if (typing) return;
      if (e.key === "Escape") {
        setPaletteOpen(false);
        return;
      }
      if (gPending) {
        gPending = false;
        clearTimeout(gT);
        const dest = destinationsRef.current.find((d) => d.gKey === e.key)?.href;
        if (dest) {
          navigate(() => router.push(dest));
          return;
        }
      }
      if (e.key === "g") {
        gPending = true;
        gT = setTimeout(() => (gPending = false), 800);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  return (
    <Ctx.Provider value={{ theme, setTheme, toggleTheme, user: currentUser, oidc, realRole, role, toggleRole, levels, dismissed, holdDismissal, settleDismissal, initialDashboards, favorites, toggleFavorite, reorderFavorites, lastOpened, recentApps, keptAliveIds, setKeptAliveIds, paletteOpen, setPaletteOpen, modalOpen, setModalOpen, signOut }}>
      <ViewerAccessCtx.Provider value={reportAccess}>{children}</ViewerAccessCtx.Provider>
    </Ctx.Provider>
  );
}
