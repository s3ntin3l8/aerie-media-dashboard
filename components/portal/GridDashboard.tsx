"use client";
// ============================================================
// AERIE — snap-to-grid dashboard engine
// 12-col grid · drag-anywhere · corner-resize · vertical packing
// mobile single-column stack · per-tile min/max from the catalog.
// Grid feel is locked to "lift" (the design-time switcher was dropped,
// matching the committed-defaults policy in CLAUDE.md).
// ============================================================
import React, { useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/components/primitives";
import { GRID, packAround, mobileStack, gridSort, type Tile, type MobileOverlay } from "@/components/portal/gridLayout";
import { widgetMeta, hasSettings, WIDGET_CATALOG } from "@/components/portal/widgetCatalog";
import { StackedContext, NaturalHeightContext } from "@/components/portal/StackedContext";

type CSS = React.CSSProperties;

interface ActiveDrag {
  kind: "drag" | "resize";
  uid: string;
  w: number;
  h: number;
  curLeft?: number;
  curTop?: number;
  cell?: { x: number; y: number };
  preview: Tile[];
}

interface GridDashboardProps {
  layout: Tile[];
  onChange: (next: Tile[]) => void;
  editing: boolean;
  renderWidget: (item: Tile, stacked: boolean) => React.ReactNode;
  onRemove: (uid: string) => void;
  onConfigure: (uid: string) => void;
  // Force the single-column stacked layout regardless of measured width. Set by the
  // mobile shell so a 721-768px phone (where useIsMobile is true but the container is
  // wider than stackBelow) still gets the stacked dashboard, not the desktop grid.
  forceStacked?: boolean;
  // Mobile-only overlay (custom stack order + mobile-hidden set) and its handlers.
  // Absent ⇒ the stacked view falls back to grid-position order, nothing hidden.
  mobileOverlay?: MobileOverlay;
  onMobileReorder?: (uid: string, dir: -1 | 1) => void;
  onMobileHide?: (uid: string) => void;
  onMobileShow?: (uid: string) => void;
}

// floating configure (gear) button shared by grid + stack
const configBtnStyle: CSS = {
  position: "absolute",
  top: 8,
  right: 40,
  width: 24,
  height: 24,
  borderRadius: 7,
  zIndex: 6,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  cursor: "pointer",
  border: "none",
  background: "color-mix(in srgb, var(--on-surface) 12%, var(--surface-container-highest))",
  color: "var(--on-surface-variant)",
  boxShadow: "var(--shadow-sm)",
};

// floating remove button shared by grid + stack
const removeBtnStyle: CSS = {
  position: "absolute",
  top: 8,
  right: 8,
  width: 24,
  height: 24,
  borderRadius: 7,
  zIndex: 6,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  cursor: "pointer",
  border: "none",
  background: "color-mix(in srgb, var(--error) 16%, var(--surface-container-highest))",
  color: "var(--error)",
  boxShadow: "var(--shadow-sm)",
};

// mobile stacked edit controls — a flex row of square buttons in the top-right
const mobileCtrlBar: CSS = { position: "absolute", top: 8, right: 8, zIndex: 6, display: "flex", gap: 6 };
const ctrlBtnBase: CSS = {
  width: 24,
  height: 24,
  borderRadius: 7,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  border: "none",
  boxShadow: "var(--shadow-sm)",
};
const neutralBtn: CSS = { ...ctrlBtnBase, background: "color-mix(in srgb, var(--on-surface) 12%, var(--surface-container-highest))", color: "var(--on-surface-variant)" };
const dangerBtn: CSS = { ...ctrlBtnBase, background: "color-mix(in srgb, var(--error) 16%, var(--surface-container-highest))", color: "var(--error)" };

// "lift" tile chrome while editing
function tileChrome(editing: boolean, isActive: boolean): CSS {
  if (!editing) return {};
  return {
    boxShadow: isActive
      ? "0 0 0 2px color-mix(in srgb, var(--primary) 70%, transparent), 0 20px 44px rgba(0,0,0,.34)"
      : "0 0 0 1px color-mix(in srgb, var(--primary) 22%, transparent), var(--shadow-card, var(--shadow-sm))",
    transform: isActive ? "scale(1.012)" : "none",
  };
}

export function GridDashboard({ layout, onChange, editing, renderWidget, onRemove, onConfigure, forceStacked, mobileOverlay, onMobileReorder, onMobileHide, onMobileShow }: GridDashboardProps) {
  const { cols, rowH, gap, stackBelow, tabletBelow } = GRID;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(1180);
  const [act, setAct] = useState<ActiveDrag | null>(null);
  const actRef = useRef<ActiveDrag | null>(null);
  const setActBoth = (v: ActiveDrag | null) => {
    actRef.current = v;
    setAct(v);
  };

  // Each layout branch renders its own wrapper element, so re-attach the observer when the
  // branch changes (otherwise it stays bound to a detached node and resizes/fold events are missed).
  const branch = forceStacked || W < stackBelow ? "stacked" : !editing && W < tabletBelow ? "tablet" : editing ? "edit" : "grid";
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setW(el.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [branch]);

  const stacked = forceStacked || W < stackBelow;
  // Tablet / foldable width: reflow the desktop arrangement into 2 natural-height columns.
  // Editing keeps the measured 12-col grid (drag/resize needs fixed cell geometry).
  const tablet = !stacked && !editing && W < tabletBelow;
  const colW = Math.max(1, (W - gap * (cols - 1)) / cols);
  const cellW = colW + gap;
  const cellH = rowH + gap;
  const pxOf = (it: { x: number; y: number; w: number; h: number }) => ({
    left: it.x * cellW,
    top: it.y * cellH,
    width: it.w * colW + (it.w - 1) * gap,
    height: it.h * rowH + (it.h - 1) * gap,
  });

  // ── drag (move) ──
  const startDrag = (e: React.PointerEvent, item: Tile) => {
    if (!editing || stacked || e.button !== 0) return;
    e.preventDefault();
    const p = pxOf(item);
    const sx = e.clientX;
    const sy = e.clientY;
    const onMove = (ev: PointerEvent) => {
      const curLeft = p.left + (ev.clientX - sx);
      const curTop = p.top + (ev.clientY - sy);
      const cx = Math.max(0, Math.min(cols - item.w, Math.round(curLeft / cellW)));
      const cy = Math.max(0, Math.round(curTop / cellH));
      const moved = layout.map((l) => (l.uid === item.uid ? { ...l, x: cx, y: cy } : l));
      setActBoth({ kind: "drag", uid: item.uid, w: item.w, h: item.h, curLeft, curTop, cell: { x: cx, y: cy }, preview: packAround(moved, item.uid) });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      const a = actRef.current;
      if (a && a.preview) onChange(a.preview);
      setActBoth(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // ── resize (corner) ──
  const startResize = (e: React.PointerEvent, item: Tile) => {
    if (!editing || stacked || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const p = pxOf(item);
    const sx = e.clientX;
    const sy = e.clientY;
    const m = widgetMeta(item.type);
    const onMove = (ev: PointerEvent) => {
      const wpx = p.width + (ev.clientX - sx);
      const hpx = p.height + (ev.clientY - sy);
      let nw = Math.round((wpx + gap) / cellW);
      let nh = Math.round((hpx + gap) / cellH);
      nw = Math.max(m.minW, Math.min(m.maxW, cols - item.x, nw));
      nh = Math.max(m.minH, Math.min(m.maxH, nh));
      const resized = layout.map((l) => (l.uid === item.uid ? { ...l, w: nw, h: nh } : l));
      setActBoth({ kind: "resize", uid: item.uid, w: nw, h: nh, preview: packAround(resized, item.uid) });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      const a = actRef.current;
      if (a?.preview) {
        let preview = a.preview;
        if (m.snapH) {
          const snappedH = Math.min(m.maxH, Math.max(m.minH, m.snapH(a.h)));
          if (snappedH !== a.h) {
            const refit = layout.map((t) => (t.uid === item.uid ? { ...t, w: a.w, h: snappedH } : t));
            preview = packAround(refit, item.uid);
          }
        }
        onChange(preview);
      }
      setActBoth(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // ===========================================================
  // STACKED (mobile) — single column, reorder + hide per device
  // ===========================================================
  if (stacked) {
    const { visible, hidden } = mobileStack(layout, mobileOverlay);
    return (
      <StackedContext.Provider value={stacked}>
      <div ref={wrapRef} style={{ display: "flex", flexDirection: "column", gap }}>
        {visible.map((item, i) => {
          return (
            // Mobile single column: each tile sizes to its widget's natural content height —
            // the grid `h` (a desktop concept) is ignored here, so short/idle widgets don't
            // reserve desktop-tall blank space. The page scrolls, not each widget; overlap is
            // prevented by the column flow + gap (inner element is left height:auto), not by a
            // reserved height. A fixed height here would re-introduce the #88/#107 overlap bug.
            <div key={item.uid} style={{ position: "relative", borderRadius: "var(--radius-xl)" }}>
              <div style={{ pointerEvents: editing ? "none" : "auto" }}>{renderWidget(item, true)}</div>
              {editing && (
                <div style={mobileCtrlBar}>
                  <button data-changes
                    onClick={() => onMobileReorder?.(item.uid, -1)}
                    disabled={i === 0}
                    title="Move up"
                    style={{ ...neutralBtn, cursor: i === 0 ? "default" : "pointer", opacity: i === 0 ? 0.4 : 1 }}
                  >
                    <Icon name="keyboard_arrow_up" size={16} />
                  </button>
                  <button data-changes
                    onClick={() => onMobileReorder?.(item.uid, 1)}
                    disabled={i === visible.length - 1}
                    title="Move down"
                    style={{ ...neutralBtn, cursor: i === visible.length - 1 ? "default" : "pointer", opacity: i === visible.length - 1 ? 0.4 : 1 }}
                  >
                    <Icon name="keyboard_arrow_down" size={16} />
                  </button>
                  {hasSettings(item.type) && (
                    <button onClick={() => onConfigure(item.uid)} title="Widget settings" style={{ ...neutralBtn, cursor: "pointer" }}>
                      <Icon name="settings" size={14} />
                    </button>
                  )}
                  <button data-changes onClick={() => onMobileHide?.(item.uid)} title="Hide on this device" style={{ ...dangerBtn, cursor: "pointer" }}>
                    <Icon name="visibility_off" size={15} />
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {editing && hidden.length > 0 && (
          <div style={{ marginTop: 4, padding: "12px 14px", borderRadius: 12, border: "1px dashed color-mix(in srgb, var(--on-surface) 16%, transparent)", background: "color-mix(in srgb, var(--surface-container-lowest) 60%, transparent)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 10 }}>
              <Icon name="visibility_off" size={14} color="var(--on-surface-variant)" />
              <span style={{ fontFamily: "var(--font-body)", fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--on-surface-variant)" }}>Hidden on this device</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {hidden.map((item) => (
                <div key={item.uid} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ flex: 1, fontSize: 13, color: "var(--on-surface)" }}>{WIDGET_CATALOG[item.type]?.name ?? item.type}</span>
                  <button data-changes onClick={() => onMobileShow?.(item.uid)} className="btn btn-ghost btn-sm" title="Show on this device">
                    <Icon name="visibility" size={15} /> Show
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      </StackedContext.Provider>
    );
  }

  // ===========================================================
  // TABLET (foldable / small tablet) — 2 columns, natural height.
  // Wide tiles (w >= 7 of 12) span both columns; narrower ones pair up. The desktop
  // arrangement order is preserved; tile `h` is ignored so content never clips.
  // ===========================================================
  if (tablet) {
    return (
      <StackedContext.Provider value={false}>
        <NaturalHeightContext.Provider value={true}>
          <div ref={wrapRef} style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gridAutoFlow: "row dense", alignItems: "start", gap }}>
            {gridSort(layout)
              .filter((t, i, a) => a.findIndex((u) => u.uid === t.uid) === i)
              .map((item) => (
              <div key={item.uid} data-testid="tablet-tile" style={{ gridColumn: item.w >= 7 ? "1 / -1" : "span 1", position: "relative", borderRadius: "var(--radius-xl)", minWidth: 0 }}>
                {renderWidget(item, false)}
              </div>
            ))}
          </div>
        </NaturalHeightContext.Provider>
      </StackedContext.Provider>
    );
  }

  // ===========================================================
  // GRID VIEW (desktop, non-editing) — CSS Grid, no JS measurement needed.
  // Renders a native CSS grid so tile geometry is computed by the browser at
  // paint time: fluid from the first pixel, identical on server and client,
  // zero layout-shift on load. The editing path below still uses measured
  // absolute pixels (it needs pxOf() for drag/resize hit-testing).
  // ===========================================================
  if (!editing) {
    return (
      <StackedContext.Provider value={stacked}>
        <div
          ref={wrapRef}
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            gridAutoRows: `${rowH}px`,
            gap: `${gap}px`,
            minHeight: 120,
          }}
        >
          {layout.map((item) => (
            <div
              key={item.uid}
              style={{
                gridColumn: `${item.x + 1} / span ${item.w}`,
                gridRow: `${item.y + 1} / span ${item.h}`,
                position: "relative",
                borderRadius: "var(--radius-xl)",
              }}
            >
              <div style={{ position: "absolute", inset: 0, borderRadius: "var(--radius-xl)", overflow: "hidden" }}>
                {renderWidget(item, false)}
              </div>
            </div>
          ))}
        </div>
      </StackedContext.Provider>
    );
  }

  // ===========================================================
  // GRID EDIT (desktop, editing) — absolute-pixel layout.
  // pxOf() requires the measured container width W; enter here
  // only after the user has clicked Edit (post-mount, W is always
  // the real measured value by then).
  // ===========================================================
  const view = act ? act.preview : layout;
  const maxB = view.reduce((m, it) => Math.max(m, it.y + it.h), 0);
  const rows = maxB + (editing ? 3 : 0);
  const hPx = Math.max(rows * cellH - gap, 120);

  return (
    <StackedContext.Provider value={stacked}>
    <div ref={wrapRef} style={{ position: "relative", width: "100%", height: hPx, transition: "height var(--dur-base)" }}>
      {/* drop placeholder */}
      {act &&
        (() => {
          const cell = act.kind === "drag" ? act.cell! : view.find((v) => v.uid === act.uid)!;
          const ph = pxOf({ x: cell.x, y: cell.y, w: act.w, h: act.h });
          return (
            <div
              aria-hidden
              style={{
                position: "absolute",
                left: ph.left,
                top: ph.top,
                width: ph.width,
                height: ph.height,
                borderRadius: "var(--radius-xl)",
                border: "1.5px dashed color-mix(in srgb, var(--primary) 60%, transparent)",
                background: "color-mix(in srgb, var(--primary) 7%, transparent)",
                transition: "left var(--dur-fast), top var(--dur-fast), width var(--dur-fast), height var(--dur-fast)",
                zIndex: 1,
              }}
            />
          );
        })()}

      {view.map((item) => {
        const isActive = !!act && act.uid === item.uid;
        const p = pxOf(item);
        const left = isActive && act!.kind === "drag" ? act!.curLeft : p.left;
        const top = isActive && act!.kind === "drag" ? act!.curTop : p.top;

        return (
          <div
            key={item.uid}
            onPointerDown={editing ? (e) => startDrag(e, item) : undefined}
            style={{
              position: "absolute",
              left,
              top,
              width: p.width,
              height: p.height,
              zIndex: isActive ? 30 : 2,
              // Only animate position/size while editing (drag/resize/auto-pack). In view mode
              // the layout is static, so a transition here would only make the post-mount width
              // correction (W: 1180 guess → measured) visible as an "expand to the right".
              transition: editing && !isActive ? "left var(--dur-base) var(--ease-move), top var(--dur-base) var(--ease-move), width var(--dur-base), height var(--dur-base), opacity var(--dur-base)" : "none",
              cursor: editing ? (isActive ? "grabbing" : "grab") : "default",
              userSelect: editing ? "none" : "auto",
              borderRadius: "var(--radius-xl)",
              ...tileChrome(editing, isActive),
            }}
          >
            {/* widget body */}
            <div style={{ position: "absolute", inset: 0, borderRadius: "var(--radius-xl)", overflow: "hidden", pointerEvents: editing ? "none" : "auto" }}>
              {renderWidget(item, false)}
            </div>

            {editing && (
              <>
                {hasSettings(item.type) && (
                  <button
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => onConfigure(item.uid)}
                    title="Widget settings"
                    style={configBtnStyle}
                  >
                    <Icon name="settings" size={14} />
                  </button>
                )}
                <button data-changes onPointerDown={(e) => e.stopPropagation()} onClick={() => onRemove(item.uid)} title="Remove widget" style={removeBtnStyle}>
                  <Icon name="close" size={15} />
                </button>
                {/* resize grip */}
                <div
                  onPointerDown={(e) => startResize(e, item)}
                  title="Resize"
                  style={{
                    position: "absolute",
                    right: 0,
                    bottom: 0,
                    width: 22,
                    height: 22,
                    cursor: "nwse-resize",
                    zIndex: 6,
                    display: "flex",
                    alignItems: "flex-end",
                    justifyContent: "flex-end",
                    padding: 3,
                    color: "var(--primary)",
                  }}
                >
                  <svg width="13" height="13" viewBox="0 0 13 13" style={{ display: "block", filter: "drop-shadow(0 1px 1px rgba(0,0,0,.35))" }}>
                    <g fill="currentColor">
                      <circle cx="11" cy="11" r="1.4" />
                      <circle cx="11" cy="6.5" r="1.4" />
                      <circle cx="6.5" cy="11" r="1.4" />
                      <circle cx="11" cy="2" r="1.4" opacity="0.55" />
                      <circle cx="2" cy="11" r="1.4" opacity="0.55" />
                      <circle cx="6.5" cy="6.5" r="1.4" opacity="0.55" />
                    </g>
                  </svg>
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
    </StackedContext.Provider>
  );
}
