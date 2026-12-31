"use client";
// A confirmation that survives going to another Admin page: saving a new service or removing
// one leaves the page that did it, and the page arrived at shows the message.
import { useEffect } from "react";
import { FLASH_MS, useFlash } from "@/components/hooks/useFlash";

let last: { text: string; at: number } | null = null;
const listeners = new Set<(text: string) => void>();

/** `carry`: the page is being left, so the one arrived at shows the message too. */
export function announce(text: string, carry = false): void {
  last = carry ? { text, at: Date.now() } : null;
  listeners.forEach((listener) => listener(text));
}

/** The message to show on this page, if any. */
export function useAnnouncement(): string | null {
  const [message, flash] = useFlash();
  useEffect(() => {
    listeners.add(flash);
    if (last && Date.now() - last.at < FLASH_MS) {
      flash(last.text);
      // Shown once. Later, so that React running this effect twice in development still shows it.
      const shown = last;
      setTimeout(() => {
        if (last === shown) last = null;
      }, 0);
    }
    return () => {
      listeners.delete(flash);
    };
  }, [flash]);
  return message;
}
