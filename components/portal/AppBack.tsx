"use client";
// ============================================================
// AERIE — from an app back to where it was opened
// Only there when the app was opened from a page. A phone has
// the arrow alone, a desktop the word beside it.
// ============================================================
import React from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/primitives";
import { useAppOrigin } from "@/components/portal/useOpenApp";
import { forgetOrigin } from "@/lib/embed/origin";
import { navigate } from "@/lib/navGuard";

export function AppBack({ appId, phone = false }: { appId: string; phone?: boolean }) {
  const router = useRouter();
  const origin = useAppOrigin(appId);
  if (!origin) return null;
  const name = `Back to ${origin.label}`;
  const back = () =>
    navigate(() => {
      // The page restores its own place, as with the title page's "Back".
      router.push(origin.href, { scroll: false });
      forgetOrigin(appId);
    });
  return (
    <button type="button" className={phone ? "aerie-shell-btn aerie-app-back-arrow" : "aerie-app-back"} aria-label={name} title={name} data-offline-ok onClick={back}>
      <Icon name="chevron_left" size={phone ? 26 : 20} />
      {!phone && <span>Back</span>}
    </button>
  );
}
