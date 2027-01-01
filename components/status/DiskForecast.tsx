"use client";
// ============================================================
// AERIE — "Full in about 3 months at the current pace"
// The line under a disk. The server words it (lib/data/diskForecast.ts).
// System reads it from the snapshot; a page for people whose snapshot
// has no disks passes the words in as `text`.
// ============================================================
import React from "react";
import { useSnapshot } from "@/components/portal/DataProvider";
import type { Disk } from "@/lib/systemProblems";

export function DiskForecast({ disk, text }: { disk: Disk; text?: string }) {
  const known = useSnapshot((s) => s.diskForecasts?.find((f) => f.name === disk.name)?.text);
  const line = text ?? known;
  return line ? <span className="aerie-disk-forecast">{line}</span> : null;
}
