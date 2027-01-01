"use client";
// ============================================================
// AERIE — the rows of the search menu (styles/search-menu.css)
// ============================================================
import React, { useEffect, useRef, useState } from "react";
import { Icon, Kbd } from "@/components/primitives";
import { ServiceLogo } from "@/components/ServiceLogo";
import { Skeleton } from "@/components/Skeleton";
import type { MenuItem } from "@/components/portal/searchMenuItems";
import { sharpness } from "@/lib/media/titleText";
import type { LibraryEntry } from "@/lib/media/libraryTypes";

/** `text` with the first place the typed words stand in it marked. */
function Marked({ text, q }: { text: string; q: string }) {
  const at = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + q.length)}</mark>
      {text.slice(at + q.length)}
    </>
  );
}

/** Where a title in the library stands. "On its way" only for one known to be followed. */
export function titleStanding(entry: LibraryEntry): { text: string; tone: "ready" | "way" | "some" | "off"; icon?: string } {
  switch (entry.state) {
    case "complete":
      return { text: "In the library", tone: "ready", icon: "check" };
    case "partial":
      return { text: entry.episodes ? `${entry.episodes.have} of ${entry.episodes.wanted} episodes` : "Partly here", tone: "some" };
    case "unreleased":
      return { text: entry.kind === "series" ? "Not aired" : "Not out yet", tone: "off" };
    case "unmonitored":
      return { text: "Not monitored", tone: "off" };
    default:
      // Only people with `library` write are told whether it is followed.
      return entry.monitored ? { text: "On its way", tone: "way" } : { text: "Not here yet", tone: "off" };
  }
}

function Poster({ entry }: { entry: LibraryEntry }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="sm-poster" aria-hidden="true">
      {entry.poster && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={entry.poster} alt="" onError={() => setFailed(true)} />
      ) : (
        <Icon name={entry.kind === "series" ? "live_tv" : "movie"} size={18} />
      )}
    </span>
  );
}

const Glyph = ({ name }: { name: string }) => (
  <span className="sm-glyph" aria-hidden="true">
    <Icon name={name} size={20} />
  </span>
);

const Keys = ({ keys }: { keys: string[] }) => (
  <span className="sm-keys" aria-hidden="true">
    {keys.map((k) => (
      <Kbd key={k}>{k}</Kbd>
    ))}
  </span>
);

function Content({ item, q, phone }: { item: MenuItem; q: string; phone: boolean }) {
  switch (item.kind) {
    case "recent":
      return (
        <>
          <ServiceLogo service={item.service} size={42} radius={12} />
          <span className="sm-name">{item.service.name}</span>
        </>
      );
    case "app":
      return (
        <>
          <span className="sm-logo" aria-hidden="true">
            <ServiceLogo service={item.service} size={36} radius={10} />
          </span>
          <span className="sm-text">
            <span className="sm-name"><Marked text={item.service.name} q={q} /></span>
          </span>
        </>
      );
    case "title": {
      const { entry } = item;
      const standing = titleStanding(entry);
      const quality = entry.state === "complete" ? sharpness(entry.resolution) : undefined;
      return (
        <>
          <Poster entry={entry} />
          <span className="sm-text">
            <span className="sm-name"><Marked text={entry.title} q={q} /></span>
            <span className="sm-sub">{[entry.kind === "series" ? "Series" : "Movie", entry.year, quality].filter(Boolean).join(", ")}</span>
          </span>
          <span className={`sm-state sm-state--${standing.tone}`}>
            {standing.icon && (
              <span aria-hidden="true">
                <Icon name={standing.icon} size={16} />
              </span>
            )}
            {standing.text}
          </span>
        </>
      );
    }
    case "page":
      return (
        <>
          <Glyph name={item.page.icon} />
          <span className="sm-text">
            <span className="sm-name"><Marked text={item.page.label} q={q} /></span>
          </span>
          {item.page.badge > 0 && (
            <span className="sm-count">
              {item.page.badge} {item.page.badgeLabel}
            </span>
          )}
          {!phone && item.page.gKey && <Keys keys={["g", item.page.gKey]} />}
        </>
      );
    case "action":
      return (
        <>
          <Glyph name={item.action.icon} />
          <span className="sm-text">
            <span className="sm-name"><Marked text={item.action.label} q={q} /></span>
          </span>
          {!phone && item.action.keys && <Keys keys={item.action.keys} />}
        </>
      );
    case "more":
      return (
        <>
          <Glyph name={item.icon} />
          <span className="sm-text">
            <span className="sm-name">{item.label}</span>
            {item.sub && <span className="sm-sub">{item.sub}</span>}
          </span>
        </>
      );
  }
}

export function SearchRow({ id, item, q, phone, active, onPick, onOpen }: {
  id: string;
  item: MenuItem;
  q: string;
  phone: boolean;
  active: boolean;
  onPick: () => void;
  onOpen: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Keep the keyboard-active option visible in the scrolling list (jsdom has no scrollIntoView).
  useEffect(() => {
    if (active) ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [active]);
  return (
    <div
      ref={ref}
      id={id}
      role="option"
      aria-selected={active}
      className={item.kind === "recent" ? "sm-app" : `sm-row sm-row--${item.kind}`}
      onClick={onOpen}
      onMouseMove={onPick}
    >
      <Content item={item} q={q} phone={phone} />
    </div>
  );
}

/** What stands for the titles until the first answer. */
export function TitlePlaceholders() {
  return (
    <div aria-hidden="true">
      {[62, 48, 55].map((width) => (
        <div key={width} className="sm-row sm-row--title sm-placeholder">
          <Skeleton w={36} h={54} radius="var(--radius-sm)" />
          <span className="sm-text">
            <Skeleton w={`${width}%`} h={13} radius="var(--radius-full)" />
            <Skeleton w={`${width / 2}%`} h={11} radius="var(--radius-full)" />
          </span>
        </div>
      ))}
    </div>
  );
}
