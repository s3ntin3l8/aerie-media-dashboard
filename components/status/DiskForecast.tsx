"use client";
// ============================================================
// AERIE — "Full in about 3 months at the current pace"
// The line under a disk. The server words it (lib/data/diskForecast.ts)
// and sends it only to people who get the disks themselves.
// ============================================================
import React from "react";
import { useData } from "@/components/portal/DataProvider";
import type { Disk } from "@/lib/systemProblems";

export function DiskForecast({ disk }: { disk: Disk }) {
  const { diskForecasts } = useData();
  const line = diskForecasts?.find((f) => f.name === disk.name);
  return line ? <span className="aerie-disk-forecast">{line.text}</span> : null;
}
