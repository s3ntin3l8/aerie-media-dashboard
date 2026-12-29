"use client";
// The reason a change didn't happen. Outside the page's layout: the hero stacks on its own.
import React from "react";
import { createPortal } from "react-dom";
import { Toast } from "@/components/modals/Toast";

export function MonitoringToast({ message }: { message: string | null }) {
  if (!message) return null;
  return createPortal(
    <div role="alert">
      <Toast message={message} />
    </div>,
    document.body,
  );
}
