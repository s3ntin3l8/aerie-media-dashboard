"use client";
// ============================================================
// AERIE — the search menu's content, from opening to closing
// Mounted anew each time it opens, so nothing is left from before.
// ============================================================
import React, { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon, Kbd } from "@/components/primitives";
import { tabToMessages } from "@/components/portal/MessageProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { SearchRow, TitlePlaceholders } from "@/components/portal/SearchRows";
import { menuGroups, recentFirst, withNumbers, withWatching, type MenuAction, type MenuItem } from "@/components/portal/searchMenuItems";
import { useNavSections } from "@/components/portal/useShellNav";
import { switchedTo } from "@/components/portal/useOpenApp";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";
import { usePaletteTitles } from "@/components/library/usePaletteTitles";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { requestSurprise } from "@/components/views/discover/surpriseRequest";
import { atLeast, NO_LEVELS } from "@/lib/auth/sections";
import { serviceIdFromPath } from "@/lib/embed/keepAlive";
import { forgetTitleOrigin } from "@/lib/embed/origin";
import { destinationsFor } from "@/lib/nav";
import { navigate } from "@/lib/navGuard";
import "@/styles/search-menu.css";

export function SearchMenu({ leaving }: { leaving: boolean }) {
  const router = useRouter();
  const { setPaletteOpen, role, levels = NO_LEVELS, theme, toggleTheme, favorites = [], recentApps = [] } = usePortal();
  const phone = useIsMobile();
  const [q, setQ] = useState("");
  // The row chosen by hand, or the title that was chosen when the words changed. Never an index: rows move.
  const [picked, setPicked] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const uid = useId();
  const listId = `${uid}-list`;

  const canLibrary = atLeast(levels, "library", "read");
  const canRequest = atLeast(levels, "requests", "write");
  const visible = useVisibleServices("launcher");
  const sections = useNavSections();
  const titles = usePaletteTitles(q, canLibrary);

  const pages = destinationsFor(levels, role).map((d) => ({
    ...d,
    badge: sections.find((s) => s.id === d.id)?.badge ?? 0,
    badgeLabel: sections.find((s) => s.id === d.id)?.badgeLabel ?? "",
  }));
  const actions: MenuAction[] = [
    // Its dialog is on Discover, for people who can see the library.
    ...(canLibrary ? [{ id: "surprise" as const, label: "Surprise me", icon: "casino" }] : []),
    theme === "light"
      ? { id: "theme", label: "Use the dark theme", icon: "dark_mode", keys: ["⌘", "D"] }
      : { id: "theme", label: "Use the light theme", icon: "light_mode", keys: ["⌘", "D"] },
  ];
  const groups = menuGroups({
    q,
    pages: withWatching(withNumbers(pages, canLibrary), atLeast(levels, "streams", "read")),
    apps: visible,
    recent: recentFirst(visible, recentApps, favorites),
    actions,
    titles: titles.items,
    canDiscover: canLibrary || atLeast(levels, "requests", "read"),
    canRequest,
    canLibrary,
  });
  const waiting = titles.loading && titles.items.length === 0;
  const shown = groups.filter((g) => g.items.length > 0 || (g.id === "titles" && waiting));

  // One flat, ordered list so the arrow keys walk all groups.
  const items = groups.flatMap((g) => g.items);
  // With nothing typed the first page is chosen, below the recent apps.
  const first = q.trim() ? items[0] : (items.find((i) => i.kind !== "recent") ?? items[0]);
  const current: MenuItem | undefined = items.find((i) => i.key === picked) ?? first;
  const cur = current ? items.indexOf(current) : -1;
  const optId = (key: string) => `${uid}-${key}`;

  const close = () => setPaletteOpen(false);
  const open = (item: MenuItem) => {
    close();
    if (item.kind === "action") {
      if (item.action.id === "theme") return toggleTheme();
      return navigate(() => {
        requestSurprise();
        router.push("/");
      });
    }
    // From the search menu there is no page to go back to.
    const app = serviceIdFromPath(item.href);
    if (app) switchedTo(app);
    else forgetTitleOrigin(item.href);
    navigate(() => router.push(item.href));
  };

  useEffect(() => {
    if (leaving) return;
    const opener = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    return () => {
      clearTimeout(t);
      // Hand focus back to whatever opened the menu.
      opener?.focus?.();
    };
  }, [leaving]);

  // aria-modal promises the page behind is inert: Tab stays on the menu's own stops (the field, and on a phone
  // its buttons; options are driven by aria-activedescendant), even if focus had wandered behind the scrim.
  useEffect(() => {
    if (leaving) return;
    const onTab = (e: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (e.key !== "Tab" || !dialog) return;
      const stops = [...dialog.querySelectorAll<HTMLElement>('input, button:not([tabindex="-1"])')];
      if (tabToMessages(e, dialog, stops)) return;
      e.preventDefault();
      const at = stops.indexOf(document.activeElement as HTMLElement);
      const next = at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length;
      stops[next]?.focus();
    };
    window.addEventListener("keydown", onTab, true);
    return () => window.removeEventListener("keydown", onTab, true);
  }, [leaving]);

  const onKey = (e: React.KeyboardEvent) => {
    // Nothing typed here is a shortcut of the page behind. ⌘K and ⌘D still are.
    if (!e.metaKey && !e.ctrlKey) e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };
  const onInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const move = (d: number) => {
      e.preventDefault();
      if (items.length) setPicked(items[(cur + d + items.length) % items.length].key);
    };
    if (e.key === "ArrowDown") move(1);
    else if (e.key === "ArrowUp") move(-1);
    // The recent apps stand side by side; with no words there is no caret for these keys to move.
    else if (!q && current?.kind === "recent" && (e.key === "ArrowRight" || e.key === "ArrowLeft")) move(e.key === "ArrowRight" ? 1 : -1);
    else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      if (items.length) setPicked(items[e.key === "Home" ? 0 : items.length - 1].key);
    } else if (e.key === "Enter" && current) {
      e.preventDefault();
      open(current);
    }
  };
  const type = (value: string) => {
    // A chosen title stays chosen while it is still found.
    setPicked(current?.kind === "title" ? current.key : null);
    setQ(value);
  };

  const what = canLibrary ? "titles, pages and apps" : "pages and apps";
  return (
    <div className="sm-scrim" data-leaving={leaving || undefined} inert={leaving} onClick={close} onKeyDown={onKey}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label="Command palette" className="sm-panel" onClick={(e) => e.stopPropagation()}>
        <div className="sm-head">
          <div className="sm-field">
            <span aria-hidden="true">
              <Icon name="search" size={20} />
            </span>
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => type(e.target.value)}
              onKeyDown={onInputKey}
              role="combobox"
              aria-label={`Search ${what}`}
              aria-expanded={items.length > 0}
              aria-controls={shown.length > 0 ? listId : undefined}
              aria-autocomplete="list"
              aria-activedescendant={current ? optId(current.key) : undefined}
              placeholder={phone ? (canLibrary ? "Titles, pages, apps" : "Pages, apps") : `Search ${what}`}
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="go"
            />
            {q && (
              <button
                type="button"
                className="btn btn-ghost btn-icon sm-clear"
                aria-label="Clear"
                // On a desktop the field is the only tab stop; Escape and the keyboard's own delete do this.
                tabIndex={phone ? 0 : -1}
                onClick={() => {
                  type("");
                  inputRef.current?.focus();
                }}
              >
                <span aria-hidden="true">
                  <Icon name="close" size={18} />
                </span>
              </button>
            )}
          </div>
          {phone && (
            <button type="button" className="btn btn-ghost sm-cancel" onClick={close}>
              Cancel
            </button>
          )}
        </div>
        <span className="sr-only" role="status">{waiting ? "Searching the library" : ""}</span>
        {/* A press in the list leaves the focus, and a phone's keyboard, with the field. */}
        {/* Focusable because it scrolls; the arrow keys of the field do that, so Tab's stops above leave it out. */}
        <div className="sm-body custom-scrollbar" tabIndex={0} onMouseDown={(e) => e.preventDefault()}>
          {shown.length === 0 ? (
            // Outside any listbox: a listbox may only contain options and groups.
            <p className="sm-none">No matches.</p>
          ) : (
            <div id={listId} role="listbox" aria-label="Results" aria-busy={waiting || undefined}>
              {shown.map((g) => (
                <div key={g.id} role="group" aria-label={g.label} className={`sm-group sm-group--${g.id}`}>
                  <div className="sm-heading" aria-hidden="true">{g.label}</div>
                  <div className="sm-items" role="presentation">
                    {g.items.map((item) => (
                      <SearchRow
                        key={item.key}
                        id={optId(item.key)}
                        item={item}
                        q={q.trim()}
                        phone={phone}
                        active={item.key === current?.key}
                        onPick={() => setPicked(item.key)}
                        onOpen={() => open(item)}
                      />
                    ))}
                    {g.id === "titles" && waiting && <TitlePlaceholders />}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        {!phone && (
          <div className="sm-foot" aria-hidden="true">
            <span><Kbd>↑</Kbd><Kbd>↓</Kbd> move</span>
            <span><Kbd>↵</Kbd> open</span>
            <span><Kbd>esc</Kbd> close</span>
          </div>
        )}
      </div>
    </div>
  );
}
