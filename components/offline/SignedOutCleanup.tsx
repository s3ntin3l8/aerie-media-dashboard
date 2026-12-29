"use client";
// The sign-in page means nobody is signed in: what the device kept for someone goes, however
// their session ended.
import { useEffect } from "react";
import { forget, setPendingSignOut } from "@/lib/offline/store";

export function SignedOutCleanup() {
  useEffect(() => {
    const clear = () => {
      forget();
      setPendingSignOut(false);
    };
    clear();
    // Again on sign-in: this page may have been open since before another tab signed out offline,
    // and that note must not sign the new session out.
    window.addEventListener("submit", clear, true);
    return () => window.removeEventListener("submit", clear, true);
  }, []);
  return null;
}
