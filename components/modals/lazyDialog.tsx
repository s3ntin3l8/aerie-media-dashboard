"use client";
// ============================================================
// AERIE — a dialog whose code is loaded on its first opening
// Not React's lazy(): that remembers a failed load, and the next
// press has to try again.
// ============================================================
import React, { useEffect, useRef, useState } from "react";
import { ModalShell } from "@/components/modals/ModalShell";
import { useMessage } from "@/components/portal/MessageProvider";
import { SkeletonLine, useLate } from "@/components/Skeleton";

export const LOAD_FAILED = "That didn't load. Please try again.";

/** What the dialog's frame shows before the dialog is there; the same as the dialog gives its ModalShell. */
export interface DialogFrame {
  title: string;
  sub?: string;
  sheet?: boolean;
  width?: number;
}

export function lazyDialog<P extends object>(load: () => Promise<React.ComponentType<P>>, frame: (props: P) => DialogFrame) {
  let loaded: React.ComponentType<P> | null = null;
  let pending: Promise<React.ComponentType<P>> | null = null;
  const fetchDialog = () =>
    (pending ??= load().then(
      (dialog) => (loaded = dialog),
      (error) => {
        pending = null;
        throw error;
      },
    ));

  function LazyDialog(props: P & { onClose: () => void }) {
    // In a function, as React would take a component for one that computes the state.
    const [{ Dialog }, setState] = useState(() => ({ Dialog: loaded }));
    const { show } = useMessage();
    const marker = useRef<HTMLSpanElement>(null);
    const close = useRef(props.onClose);
    useEffect(() => {
      close.current = props.onClose;
    });

    useEffect(() => {
      if (Dialog) return;
      let wanted = true;
      fetchDialog().then(
        (dialog) => {
          if (!wanted) return;
          // The dialog takes the frame's place: useOverlay neither shows that one leaving nor this one arriving.
          marker.current?.setAttribute("data-replaced", "");
          setState({ Dialog: dialog });
        },
        () => {
          if (!wanted) return;
          // A file that an update of Aerie has removed only comes back with a new page.
          show({ text: LOAD_FAILED, tone: "failed", action: { label: "Reload", run: () => window.location.reload() } });
          close.current();
        },
      );
      return () => {
        wanted = false;
      };
    }, [Dialog, show]);

    if (Dialog) return <Dialog {...props} />;
    return <Waiting {...frame(props)} onClose={props.onClose} marker={marker} />;
  }

  /** A load that fails here says nothing: the press asks again. */
  const preload = () => void fetchDialog().catch(() => {});
  return Object.assign(LazyDialog, {
    preload,
    /** For the button that opens it. */
    preloadOn: { onPointerEnter: preload, onPointerDown: preload, onFocus: preload },
  });
}

/** A quick load shows nothing at all. */
function Waiting({ onClose, marker, ...frame }: DialogFrame & { onClose: () => void; marker: React.Ref<HTMLSpanElement> }) {
  if (!useLate()) return null;
  return (
    <ModalShell {...frame} open onClose={onClose}>
      <span ref={marker} />
      {/* Late already, so not in a `Loading`, which would wait once more. */}
      <span className="sr-only" role="status">Loading</span>
      <div aria-hidden="true" style={{ padding: 20 }}>
        <SkeletonLine w="70%" />
        <SkeletonLine w="90%" />
        <SkeletonLine w="55%" />
      </div>
    </ModalShell>
  );
}
