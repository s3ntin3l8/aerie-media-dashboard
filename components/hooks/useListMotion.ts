// ============================================================
// AERIE — a row that leaves fades, the others close the gap
// Give the returned ref to a list. What is moved or faded is only a
// transform or the opacity, and only when a row is gone: a poll that
// changes values (or adds rows) moves nothing. The row that left is
// already gone from React, so what fades is a copy of it, which takes
// no clicks and is hidden from screen readers. A list that is itself
// removed takes its rows with it.
// ============================================================
import { reducedMotion } from "@/components/hooks/usePresence";

export const LIST_MOVE_MS = 240;
const GHOST = "data-ghost";

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const rowsOf = (list: HTMLElement) => [...list.children].filter((el): el is HTMLElement => el instanceof HTMLElement && !el.hasAttribute(GHOST));

const measure = (list: HTMLElement) =>
  new Map<HTMLElement, Box>(rowsOf(list).map((el) => [el, { left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight }]));

const easing = (el: Element) => getComputedStyle(el).getPropertyValue("--ease-move").trim() || "ease-in-out";

function fadeOut(list: HTMLElement, row: HTMLElement, box: Box) {
  const ghost = row.cloneNode(true) as HTMLElement;
  ghost.setAttribute(GHOST, "");
  ghost.setAttribute("aria-hidden", "true");
  ghost.setAttribute("inert", "");
  ghost.removeAttribute("id");
  for (const el of ghost.querySelectorAll("[id]")) el.removeAttribute("id");
  Object.assign(ghost.style, {
    position: "absolute",
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    boxSizing: "border-box",
    margin: "0",
    pointerEvents: "none",
  });
  list.appendChild(ghost);
  ghost.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: LIST_MOVE_MS, easing: "ease-in", fill: "forwards" });
  setTimeout(() => ghost.remove(), LIST_MOVE_MS);
}

/** Follows one list until the returned cleanup runs. */
function followList(list: HTMLElement | null) {
  if (!list) return;
  // The rows' places are read relative to the list.
  list.style.position ||= "relative";
  let rows = measure(list);
  // A new value, a picture that loads or a part that opens in a row moves the others without a change to the list.
  const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => void (rows = measure(list)));
  const watch = () => {
    if (!resize) return;
    resize.disconnect();
    resize.observe(list);
    for (const row of rows.keys()) resize.observe(row);
  };
  watch();

  const changes = new MutationObserver(() => {
    const next = measure(list);
    const gone = [...rows].filter(([row]) => row.parentElement !== list);
    const added = [...next.keys()].some((row) => !rows.has(row));
    const changed = added || gone.length > 0;
    // Rows that were replaced by others are a new list, not a gap to close.
    if (gone.length > 0 && !added && !reducedMotion()) {
      for (const [row, box] of gone) fadeOut(list, row, box);
      for (const [row, box] of next) {
        const was = rows.get(row)!;
        const x = was.left - box.left;
        const y = was.top - box.top;
        if (x || y) row.animate?.([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], { duration: LIST_MOVE_MS, easing: easing(list) });
      }
    }
    rows = next;
    if (changed) watch();
  });
  // Only rows coming and going; what changes inside them is the resize observer's business.
  changes.observe(list, { childList: true });

  return () => {
    changes.disconnect();
    resize?.disconnect();
  };
}

/** One ref per list; the same one may be given to several. */
export const useListMotion = () => followList;
