"use client";
// ============================================================
// AERIE — Admin · Operations sub-view
// The newest changes made to other services, and by whom. Loads on open.
// ============================================================
import React, { useEffect, useState } from "react";
import { Eyebrow, Pill, listDivider } from "@/components/primitives";
import { useData } from "@/components/portal/DataProvider";
import { getOperations } from "@/app/(portal)/admin/operations-actions";
import type { OperationEntry } from "@/lib/admin/operations";

const COLS = "1.1fr 1fr 1.2fr 0.9fr 1fr 1.6fr";
const muted: React.CSSProperties = { fontSize: 12, color: "var(--on-surface-variant)", minWidth: 0, overflowWrap: "anywhere" };
const strong: React.CSSProperties = { fontWeight: 700, fontSize: 13.5, color: "var(--on-surface)", minWidth: 0, overflowWrap: "anywhere" };
const box: React.CSSProperties = { borderRadius: 16, border: "1px solid var(--outline-variant)", overflow: "hidden", background: "var(--surface-container-lowest)" };

const fmtTime = (at: Date) =>
  new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

function Result({ entry }: { entry: OperationEntry }) {
  return (
    <div style={{ minWidth: 0 }}>
      <Pill tone={entry.ok ? "originator-own" : "error"}>{entry.ok ? "Succeeded" : "Failed"}</Pill>
      {entry.error && <div style={{ ...muted, fontSize: 11, marginTop: 4 }}>{entry.error}</div>}
    </div>
  );
}

export function AdminOperations({ isMobile }: { isMobile: boolean }) {
  const { allServices } = useData();
  const [entries, setEntries] = useState<OperationEntry[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    getOperations().then(setEntries, () => setFailed(true));
  }, []);

  if (failed || entries === null) {
    return (
      <div style={{ padding: 40, textAlign: "center", color: "var(--on-surface-variant)", fontSize: 13 }}>
        {failed ? "Couldn’t load operations." : "Loading operations…"}
      </div>
    );
  }
  if (entries.length === 0) {
    return (
      <div style={box}>
        <div style={{ padding: 18, fontSize: 12.5, color: "var(--on-surface-variant)" }}>No operations recorded yet.</div>
      </div>
    );
  }

  const serviceName = (id: string) => allServices.find((s) => s.id === id)?.name ?? id;

  if (isMobile) {
    return (
      <div style={box}>
        {entries.map((e, i) => (
          <div key={e.id} style={{ display: "flex", flexDirection: "column", gap: 5, padding: "12px 14px", borderTop: listDivider(i) }}>
            <span style={strong}>{e.action}</span>
            <span style={muted}>
              {serviceName(e.serviceId)}
              {e.target ? ` · ${e.target}` : ""}
            </span>
            <span style={muted}>{e.userName} · {fmtTime(e.at)}</span>
            <Result entry={e} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="aerie-x-scroll">
      <div style={{ ...box, minWidth: 760 }}>
        <div style={{ display: "grid", gridTemplateColumns: COLS, gap: 12, padding: "11px 18px", borderBottom: "1px solid var(--outline-variant)", background: "color-mix(in srgb, var(--surface-container) 50%, transparent)" }}>
          {["Time", "Person", "Action", "Service", "Target", "Result"].map((h) => (
            <Eyebrow key={h}>{h}</Eyebrow>
          ))}
        </div>
        {entries.map((e, i) => (
          <div key={e.id} style={{ display: "grid", gridTemplateColumns: COLS, gap: 12, alignItems: "center", padding: "12px 18px", borderTop: listDivider(i) }}>
            <span style={{ ...muted, fontFamily: "var(--font-mono)" }}>{fmtTime(e.at)}</span>
            <span style={muted}>{e.userName}</span>
            <span style={strong}>{e.action}</span>
            <span style={muted}>{serviceName(e.serviceId)}</span>
            <span style={muted}>{e.target ?? "—"}</span>
            <Result entry={e} />
          </div>
        ))}
      </div>
    </div>
  );
}
