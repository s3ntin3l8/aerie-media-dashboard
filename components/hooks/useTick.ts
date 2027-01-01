"use client";
// ============================================================
// AERIE — a shared ticking clock (epoch ms) for live progress
// ============================================================
import { useEffect, useState } from "react";

export function useTick(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
