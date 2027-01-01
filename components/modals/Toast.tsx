"use client";
// ============================================================
// AERIE — how one message looks (components/portal/MessageProvider.tsx
// shows them; nothing else renders this)
// ============================================================
import React from "react";
import { Icon } from "@/components/primitives";

export function Toast({
  text,
  tone,
  action,
  onClose,
}: {
  text: string;
  tone: "ok" | "failed";
  action?: { label: string; run: () => void };
  onClose: () => void;
}) {
  const failed = tone === "failed";
  return (
    <div className="aerie-message slide-in-right" data-tone={tone}>
      <span aria-hidden="true" className="aerie-message-icon">
        <Icon name={failed ? "error" : "check_circle"} size={18} />
      </span>
      <span className="aerie-message-text" role={failed ? "alert" : undefined}>
        {text}
      </span>
      {action && (
        <button type="button" className="aerie-message-action" onClick={action.run}>
          {action.label}
        </button>
      )}
      <button type="button" className="aerie-message-close" aria-label="Close" onClick={onClose}>
        <span aria-hidden="true" style={{ display: "inline-flex" }}>
          <Icon name="close" size={18} />
        </span>
      </button>
    </div>
  );
}
