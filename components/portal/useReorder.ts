"use client";
// ============================================================
// AERIE — reordering the pinned apps in the rail
// Pointer: drag an icon up or down. Keyboard: Alt+Arrow up/down on the
// focused app. A drag never opens the app; a click still does.
// ============================================================
import { useCallback, useEffect, useRef, useState } from "react";
import { moveTo } from "@/lib/favorites";

/** How far a press must travel before it counts as a drag and not a click. */
const DRAG_THRESHOLD = 4;

export function useReorder(ids: string[], commit: (order: string[], moved: string) => void) {
  const [drag, setDrag] = useState<{ id: string; order: string[] } | null>(null);
  const items = useRef(new Map<string, HTMLElement>());
  const dragged = useRef(false);
  const stop = useRef<(() => void) | null>(null);
  const latest = useRef({ ids, commit });
  useEffect(() => {
    latest.current = { ids, commit };
  });
  useEffect(() => () => stop.current?.(), []);

  const setItem = useCallback((id: string, el: HTMLElement | null) => {
    if (el) items.current.set(id, el);
    else items.current.delete(id);
  }, []);

  const onPointerDown = (id: string, down: React.PointerEvent) => {
    stop.current?.();
    dragged.current = false;
    if (down.button !== 0) return;
    const { clientX, clientY, pointerId } = down;
    let order: string[] | null = null;
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if (!order && Math.hypot(e.clientX - clientX, e.clientY - clientY) < DRAG_THRESHOLD) return;
      dragged.current = true;
      const current = order ?? latest.current.ids;
      const above = current.filter((other) => {
        if (other === id) return false;
        const box = items.current.get(other)?.getBoundingClientRect();
        return box != null && box.top + box.height / 2 < e.clientY;
      }).length;
      order = moveTo(current, id, above);
      setDrag({ id, order });
    };
    const end = (save: boolean) => {
      stop.current?.();
      setDrag(null);
      if (save && order && order.join() !== latest.current.ids.join()) latest.current.commit(order, id);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId === pointerId) end(true);
    };
    const cancel = (e: PointerEvent) => {
      if (e.pointerId === pointerId) end(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") end(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key);
    stop.current = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key);
      stop.current = null;
    };
  };

  const onKeyDown = (id: string, e: React.KeyboardEvent) => {
    if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    // A held key would send one save per repeat.
    if (e.repeat) return;
    const order = moveTo(ids, id, ids.indexOf(id) + (e.key === "ArrowUp" ? -1 : 1));
    if (order.join() !== ids.join()) commit(order, id);
  };

  /** The click that ends a drag must not open the app. */
  const onClick = (e: React.MouseEvent) => {
    // A click from the keyboard (detail 0) ends no drag, not even a cancelled one.
    if (dragged.current && e.detail !== 0) e.preventDefault();
    dragged.current = false;
  };

  return { order: drag?.order ?? ids, draggingId: drag?.id ?? null, setItem, onPointerDown, onKeyDown, onClick };
}
