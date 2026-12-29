"use client";
// ============================================================
// AERIE — a message that goes away by itself (for Toast)
// A new message starts the time over; leaving the page ends it.
// ============================================================
import { useCallback, useEffect, useRef, useState } from "react";

export const FLASH_MS = 2600;

export function useFlash(): [message: string | null, flash: (message: string) => void] {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flash = useCallback((text: string) => {
    clearTimeout(timer.current);
    setMessage(text);
    timer.current = setTimeout(() => setMessage(null), FLASH_MS);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [message, flash];
}
