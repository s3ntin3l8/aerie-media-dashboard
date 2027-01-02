// ============================================================
// AERIE — what the search menu lists, in order (pure)
// With nothing typed: recent apps, pages, actions. With text: titles,
// pages, apps, actions, then the two searches elsewhere.
// ============================================================
import { MAX_RECENT_APPS } from "@/components/portal/recentApps";
import { titleHref } from "@/lib/media/titleHref";
import type { LibraryEntry } from "@/lib/media/libraryTypes";
import type { NavItem } from "@/lib/nav";
import type { Service } from "@/lib/types";

export interface MenuPage extends NavItem {
  badge: number;
  badgeLabel: string;
  /** Other words it is found by. */
  keywords?: string[];
}

/** Who's watching has no navigation entry: the search menu adds it for people with `streams` read. */
export const WATCHING_PAGE: MenuPage = {
  id: "streams",
  href: "/streams",
  icon: "play_circle",
  label: "Who's watching",
  keywords: ["streams"],
  badge: 0,
  badgeLabel: "",
  isActive: (p) => p === "/streams",
};

/** The pages with Who's watching after the sections, before Settings. */
export function withWatching(pages: MenuPage[], canWatch: boolean): MenuPage[] {
  if (!canWatch) return pages;
  const at = pages.findIndex((p) => p.id === "admin");
  return at < 0 ? [...pages, WATCHING_PAGE] : [...pages.slice(0, at), WATCHING_PAGE, ...pages.slice(at)];
}

export const NUMBERS_PAGE: MenuPage = {
  id: "library-numbers",
  href: "/library/numbers",
  icon: "bar_chart",
  label: "Library in numbers",
  keywords: ["statistics", "space"],
  badge: 0,
  badgeLabel: "",
  isActive: (p) => p === "/library/numbers",
};

/** The pages with the library's numbers right after the Library. */
export function withNumbers(pages: MenuPage[], canLibrary: boolean): MenuPage[] {
  const at = pages.findIndex((p) => p.id === "library");
  if (!canLibrary || at < 0) return pages;
  return [...pages.slice(0, at + 1), NUMBERS_PAGE, ...pages.slice(at + 1)];
}

export interface MenuAction {
  id: "surprise" | "theme";
  label: string;
  icon: string;
  keys?: string[];
}

export type MenuItem =
  | { key: string; kind: "recent"; href: string; service: Service }
  | { key: string; kind: "page"; href: string; page: MenuPage }
  | { key: string; kind: "app"; href: string; service: Service }
  | { key: string; kind: "title"; href: string; entry: LibraryEntry }
  | { key: string; kind: "action"; action: MenuAction }
  | { key: string; kind: "more"; href: string; icon: string; label: string; sub?: string };

export interface MenuGroup {
  id: "recent" | "titles" | "goto" | "apps" | "actions" | "more";
  label: string;
  items: MenuItem[];
}

/** Up to MAX_RECENT_APPS apps: the last opened first, then pinned ones. Only those in `visible`. */
export function recentFirst(visible: Service[], recent: string[], pinned: string[]): Service[] {
  return [...new Set([...recent, ...pinned])]
    .flatMap((id) => visible.find((s) => s.id === id) ?? [])
    .slice(0, MAX_RECENT_APPS);
}

export function menuGroups({
  q,
  pages,
  apps,
  recent,
  actions,
  titles,
  canDiscover,
  canRequest,
  canLibrary,
}: {
  q: string;
  pages: MenuPage[];
  apps: Service[];
  recent: Service[];
  actions: MenuAction[];
  titles: LibraryEntry[];
  canDiscover: boolean;
  canRequest: boolean;
  canLibrary: boolean;
}): MenuGroup[] {
  const text = q.trim();
  const ql = text.toLowerCase();
  const has = (...values: string[]) => values.some((v) => v.toLowerCase().includes(ql));

  const pageItems: MenuItem[] = pages.filter((p) => has(p.label, ...(p.keywords ?? []))).map((page) => ({ key: `page-${page.id}`, kind: "page", href: page.href, page }));
  const actionItems: MenuItem[] = actions.filter((a) => has(a.label)).map((action) => ({ key: `action-${action.id}`, kind: "action", action }));

  const groups: MenuGroup[] = !text
    ? [
        { id: "recent", label: "Recent apps", items: recent.map((service) => ({ key: `recent-${service.id}`, kind: "recent", href: `/s/${service.id}`, service })) },
        { id: "goto", label: "Go to", items: pageItems },
        { id: "actions", label: "Do", items: actionItems },
      ]
    : [
        {
          id: "titles",
          label: "Titles",
          items: titles.flatMap((entry): MenuItem[] => {
            const href = titleHref(entry);
            return href ? [{ key: `title-${entry.kind}-${entry.tmdbId ?? entry.tvdbId}`, kind: "title", href, entry }] : [];
          }),
        },
        { id: "goto", label: "Go to", items: pageItems },
        { id: "apps", label: "Apps", items: apps.filter((s) => has(s.name, s.host)).map((service) => ({ key: `app-${service.id}`, kind: "app", href: `/s/${service.id}`, service })) },
        { id: "actions", label: "Do", items: actionItems },
        { id: "more", label: "More", items: moreItems(text, canDiscover, canRequest, canLibrary) },
      ];
  return groups;
}

function moreItems(text: string, canDiscover: boolean, canRequest: boolean, canLibrary: boolean): MenuItem[] {
  const q = encodeURIComponent(text);
  const items: MenuItem[] = [];
  if (canDiscover) {
    const sub = canRequest ? "See more titles, or ask for one" : "See more titles";
    items.push({ key: "more-discover", kind: "more", href: `/?q=${q}`, icon: "search", label: `Search Discover for “${text}”`, sub });
  }
  if (canLibrary) items.push({ key: "more-library", kind: "more", href: `/library?q=${q}`, icon: "video_library", label: `Show “${text}” in the library` });
  return items;
}
