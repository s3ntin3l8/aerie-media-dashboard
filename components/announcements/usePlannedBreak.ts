"use client";
// ============================================================
// AERIE — "Planned break until 22:00", in the person's time zone
// ============================================================
import { useSyncExternalStore } from "react";
import { formatWhen } from "@/lib/announcements";

const subscribe = () => () => {};

/** The server renders it without the time (it doesn't know the zone), so hydration matches. */
export function usePlannedBreak(until: string | undefined): string {
  const when = useSyncExternalStore(subscribe, () => (until ? formatWhen(until) : ""), () => "");
  return when ? `Planned break until ${when}` : "Planned break";
}

/** The chip's texts; a phone's top bar only has room for the time. */
export function plannedChip(planned: string): { text: string; short: string } {
  const short = planned.startsWith("Planned break until ") ? `Until ${planned.slice("Planned break until ".length)}` : "Break";
  return { text: planned, short };
}
