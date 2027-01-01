"use client";
// "Choose a release", loaded on its first opening (ReleasePicker.tsx).
import { lazyDialog } from "@/components/modals/lazyDialog";
import type { ReleasePickerProps } from "@/components/modals/ReleasePicker";

export const LazyReleasePicker = lazyDialog<ReleasePickerProps>(
  () => import("@/components/modals/ReleasePicker").then((m) => m.ReleasePicker),
  (p) => ({ title: "Choose a release", sub: p.title, sheet: true, width: 1160 }),
);
