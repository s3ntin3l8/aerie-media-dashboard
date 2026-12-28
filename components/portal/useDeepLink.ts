"use client";
// ============================================================
// AERIE — where an app's iframe points
// ------------------------------------------------------------
// A deep link (/s/<id>?at=) navigates the frame that is already there, without
// remounting it. Once applied, `at` leaves the address bar, so the same link
// used again is a new one and works again.
// ============================================================
import { useEffect, useRef, useState } from "react";
import { embedSrc } from "@/lib/embed/deepLink";

export function useDeepLink(scheme: string, host: string, deepPath?: string) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [frameSrc, setFrameSrc] = useState(() => embedSrc(scheme, host, deepPath));
  const srcRef = useRef(frameSrc);
  const applied = useRef(deepPath);
  useEffect(() => {
    if (deepPath && deepPath !== applied.current) {
      const url = embedSrc(scheme, host, deepPath);
      // Same address as the frame was last given: React would leave it alone.
      if (url === srcRef.current) {
        if (frameRef.current) frameRef.current.src = url;
      } else {
        srcRef.current = url;
        setFrameSrc(url);
      }
    }
    applied.current = deepPath;
    if (!deepPath) return;
    const here = new URL(window.location.href);
    if (!here.searchParams.has("at")) return;
    here.searchParams.delete("at");
    window.history.replaceState(null, "", here.pathname + here.search);
  }, [deepPath, scheme, host]);
  return { frameRef, frameSrc };
}
