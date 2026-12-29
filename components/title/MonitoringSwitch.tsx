"use client";
// ============================================================
// AERIE — the switch "Look for better versions"
// Moves at once, and back with the reason when the change failed.
// ============================================================
import React, { useEffect, useRef, useState } from "react";
import { setMonitored } from "@/app/(portal)/library/actions";
import { useFlash } from "@/components/hooks/useFlash";
import { MonitoringToast } from "@/components/title/MonitoringToast";
import { useTitlePage } from "@/components/title/TitleContext";
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import "@/styles/monitoring.css";

export const MONITOR_LABEL = "Look for better versions";

export function MonitoringSwitch({
  target,
  checked,
  source,
  label,
  visible,
}: {
  target: MonitorTarget;
  checked: boolean;
  /** The answer `checked` came from: once a later one arrives, it says what is so. */
  source: object;
  /** The accessible name. */
  label: string;
  /** Show the words beside the switch, with this line below them. */
  visible?: { hint: string } | boolean;
}) {
  const { refresh } = useTitlePage();
  const [error, flash] = useFlash();
  const [asked, setAsked] = useState<{ value: boolean; settled: object | null } | null>(null);
  const latest = useRef(source);
  const busy = useRef(false);
  const [sending, setSending] = useState(false);
  useEffect(() => {
    latest.current = source;
  }, [source]);
  const value = asked && (asked.settled === null || asked.settled === source) ? asked.value : checked;

  const toggle = async () => {
    if (busy.current) return;
    busy.current = true;
    setSending(true);
    const next = !value;
    setAsked({ value: next, settled: null });
    const result = await setMonitored(target, next).catch(() => ({ ok: false as const, message: "That couldn't be changed. Please try again." }));
    busy.current = false;
    setSending(false);
    if (result.ok) {
      setAsked({ value: next, settled: latest.current });
    } else {
      setAsked(null);
      flash(result.message);
    }
    refresh();
  };

  const hint = typeof visible === "object" ? visible.hint : value ? "Monitored" : "Not monitored";
  return (
    <>
      <button type="button" role="switch" aria-checked={value} aria-busy={sending || undefined} aria-label={label} className="monitor-switch" data-changes onClick={() => void toggle()}>
        <span className="monitor-track" aria-hidden="true">
          <span />
        </span>
        {visible && (
          <span className="monitor-words" aria-hidden="true">
            <strong>{MONITOR_LABEL}</strong>
            <span>{hint}</span>
          </span>
        )}
      </button>
      <MonitoringToast message={error} />
    </>
  );
}
