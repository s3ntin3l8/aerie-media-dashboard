"use client";
// The building blocks of the service form.
import React, { useState } from "react";
import { Icon } from "@/components/primitives";
import { Toggle } from "@/components/modals/ModalShell";
import { splitAddress, type Scheme } from "@/lib/admin/serviceForm";

/** An icon beside words that already say it: its glyph name isn't read out. */
export function Glyph({ name, size }: { name: string; size: number }) {
  return (
    <span className="svc-glyph" aria-hidden="true">
      <Icon name={name} size={size} />
    </span>
  );
}

export function Section({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="svc-section" aria-label={title}>
      <div className="svc-section-head">
        <h2>{title}</h2>
        {sub && <p>{sub}</p>}
      </div>
      <div className="svc-section-body">{children}</div>
    </section>
  );
}

/** A label above one control, with room for a line of help below it. */
export function Input({ label, help, children }: { label: string; help?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="svc-field">
      <label>
        <span>{label}</span>
        {children}
      </label>
      {help && <p className="svc-help">{help}</p>}
    </div>
  );
}

export function Switch({ title, desc, on, onChange, locked = false, saves = false }: {
  title: string;
  desc?: string;
  on: boolean;
  onChange?: (v: boolean) => void;
  locked?: boolean;
  /** saves at once, so it is off without a connection */
  saves?: boolean;
}) {
  return (
    <div className="svc-row" data-locked={locked || undefined}>
      <div>
        <strong>{title}</strong>
        {desc && <span>{desc}</span>}
      </div>
      {locked ? (
        <span className="svc-locked" role="img" aria-label={`${title}: always on`}>
          <Icon name="lock" size={16} />
        </span>
      ) : (
        <Toggle label={title} on={on} onChange={(v) => onChange?.(v)} saves={saves} color="var(--primary)" />
      )}
    </div>
  );
}

export function Fold({ title, summary, open = false, children }: { title: string; summary: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details className="svc-fold" open={open || undefined}>
      <summary>
        <div>
          <strong>{title}</strong>
          <span>{summary}</span>
        </div>
        <Glyph name="expand_more" size={20} />
      </summary>
      <div className="svc-fold-body">{children}</div>
    </details>
  );
}

/** Scheme and host in one field. What is typed stays as typed while it means the same. */
export function AddressInput({ scheme, host, fallback, placeholder, onChange }: {
  scheme: Scheme;
  host: string;
  /** the scheme of an address typed without one */
  fallback: Scheme;
  placeholder: string;
  onChange: (scheme: Scheme, host: string) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const meant = typed === null ? null : splitAddress(typed, fallback);
  const shown = typed !== null && meant?.rest === host && (host === "" || meant.scheme === scheme) ? typed : host && `${scheme}://${host}`;
  return (
    <input
      className="input svc-mono"
      value={shown}
      placeholder={placeholder}
      inputMode="url"
      autoCapitalize="none"
      spellCheck={false}
      onChange={(e) => {
        setTyped(e.target.value);
        const next = splitAddress(e.target.value, fallback);
        onChange(next.scheme, next.rest);
      }}
      onBlur={() => setTyped(null)}
    />
  );
}
