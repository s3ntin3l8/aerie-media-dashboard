"use client";
// The sign-in page means nobody is signed in: what the device kept for someone goes, however
// their session ended.
import { useEffect } from "react";
import { forget, setPendingSignOut } from "@/lib/offline/store";

export function SignedOutCleanup() {
  useEffect(() => {
    forget();
    setPendingSignOut(false);
  }, []);
  return null;
}
