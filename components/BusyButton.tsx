"use client";
// ============================================================
// AERIE — a button whose action is running
// It ignores presses and Enter and sends no form, but is not
// `disabled`, so it keeps the focus. The label stays; the spinner
// is drawn by styles/components.css (`aria-busy`) and `busyText`
// is read out. The offline guard can still turn it off.
// ============================================================
import React from "react";

export type BusyButtonProps = React.ComponentProps<"button"> & {
  busy?: boolean;
  /** what is read out while it runs */
  busyText?: string;
};

export function BusyButton({ busy = false, busyText = "Working", disabled, onClick, type = "button", ...rest }: BusyButtonProps) {
  return (
    <>
      <button
        {...rest}
        type={type}
        // Busy is not "not allowed": `disabled` would drop the focus.
        disabled={busy ? false : disabled}
        aria-busy={busy || undefined}
        aria-disabled={busy || rest["aria-disabled"]}
        onClick={(e) => {
          if (!busy) return onClick?.(e);
          e.preventDefault();
          e.stopPropagation();
        }}
      />
      {/* Beside the button, so its name stays the label; there before the text, so that it is announced. */}
      <span className="sr-only busy-status" aria-live="polite">
        {busy ? busyText : ""}
      </span>
    </>
  );
}
