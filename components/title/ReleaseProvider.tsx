"use client";
// ============================================================
// AERIE — "Choose a release" on a title's page
// One dialog for the whole page, so its message outlives it.
// ============================================================
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { grabRelease } from "@/app/(portal)/library/actions";
import { useFlash } from "@/components/hooks/useFlash";
import { ReleasePicker, type ReleasePickerProps } from "@/components/modals/ReleasePicker";
import { Toast } from "@/components/modals/Toast";

export type ReleaseChoice = Pick<ReleasePickerProps, "target" | "title" | "current">;

/** The download client takes a moment: the title is read again after these. */
export const LOOK_AGAIN_MS = [0, 3_000, 10_000];
export const GRABBED = "Sent to the download client.";

const ReleaseContext = createContext<((choice: ReleaseChoice) => void) | null>(null);

export function useChooseRelease(): (choice: ReleaseChoice) => void {
  const open = useContext(ReleaseContext);
  if (!open) throw new Error("useChooseRelease must be used within a ReleaseProvider");
  return open;
}

export function ReleaseProvider({ refresh, children }: { refresh: () => void; children: React.ReactNode }) {
  const [choice, setChoice] = useState<ReleaseChoice | null>(null);
  const [message, flash] = useFlash();
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const grabbed = () => {
    setChoice(null);
    flash(GRABBED);
    timers.current.forEach(clearTimeout);
    timers.current = LOOK_AGAIN_MS.map((ms) => setTimeout(refresh, ms));
  };

  return (
    <ReleaseContext.Provider value={setChoice}>
      {children}
      {/* Outside the page's layout: the hero and the season rows stack on their own. */}
      {choice && createPortal(<ReleasePicker {...choice} grab={grabRelease} onGrabbed={grabbed} onClose={() => setChoice(null)} />, document.body)}
      {message && createPortal(<Toast message={message} />, document.body)}
    </ReleaseContext.Provider>
  );
}
