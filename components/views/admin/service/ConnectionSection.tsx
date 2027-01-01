"use client";
// Connection: the key and its test, and the two addresses.
import React, { useState } from "react";
import { Icon } from "@/components/primitives";
import { matchPreset } from "@/lib/servicePresets";
import type { ServiceForm } from "@/lib/admin/serviceForm";
import { AddressInput, Input, Section } from "./fields";
import { BusyButton } from "@/components/BusyButton";

export type TestState = { state: "idle" } | { state: "testing" } | { state: "ok"; version: string } | { state: "failed" };

export function ConnectionSection({ form, set, savedId, adding, hasSecret, refused, test, onTest }: {
  form: ServiceForm;
  set: (patch: Partial<ServiceForm>) => void;
  savedId: string | null;
  /** On the page for adding, the name comes first: nothing can be saved without it. */
  adding: boolean;
  hasSecret: boolean;
  /** Set when the service refuses its stored key: its name. */
  refused?: string;
  test: TestState;
  onTest: () => void;
}) {
  const [reveal, setReveal] = useState(false);
  const preset = matchPreset(savedId ?? form.name) ?? matchPreset(form.logoSlug);
  const secret = preset?.secret;
  // A "userpass" service wants a colon-separated pair; a test without the ":" can't work.
  const malformed = secret?.kind === "userpass" && form.apiKey.trim() !== "" && !form.apiKey.includes(":");
  const canTest = !malformed && form.name.trim() !== "" && form.host.trim() !== "" && (savedId !== null || form.apiKey.trim() !== "");
  const label = secret?.label ?? "Key";

  return (
    <Section title="Connection" sub="The key is stored encrypted and never shown again.">
      {adding && <NameInput form={form} set={set} presets={savedId === null} />}
      <div className="svc-field">
        <div className="svc-key">
          <label>
            <span>{label}</span>
            <input
              className="input svc-mono"
              type={reveal ? "text" : "password"}
              autoComplete="new-password"
              value={form.apiKey}
              onChange={(e) => set({ apiKey: e.target.value })}
              placeholder={refused ? (secret?.placeholder ?? "Paste the new key") : hasSecret ? "•••••••• saved" : (secret?.placeholder ?? "Paste the key")}
              aria-invalid={refused ? true : undefined}
              aria-describedby={refused ? "svc-key-refused" : undefined}
            />
          </label>
          <button type="button" className="btn btn-secondary btn-icon" onClick={() => setReveal((r) => !r)} aria-label={reveal ? "Hide what you typed" : "Show what you typed"}>
            <Icon name={reveal ? "visibility_off" : "visibility"} size={18} />
          </button>
          <BusyButton data-changes className="btn btn-secondary" onClick={onTest} busy={test.state === "testing"} busyText="Saving and testing" disabled={!canTest} title="Save and test connection">
            Test
          </BusyButton>
        </div>
        {refused && (
          <p id="svc-key-refused" className="svc-help" data-tone="bad">
            {/* qBittorrent is asked to sign in, and mostly refuses with a 200. */}
            {preset?.logoSlug === "qbittorrent" ? `${refused} refused the sign-in.` : `${refused} answered “401 Unauthorized”.`}
            {preset?.keyAt && ` Copy the key from ${refused} under ${preset.keyAt}.`}
          </p>
        )}
        {secret?.hint && <p className="svc-help">{secret.hint}</p>}
        {malformed && (
          <p className="svc-help" data-tone="warn">Expected {secret?.placeholder ?? "user:password"} — include the “:” separator</p>
        )}
        <p className="svc-help" role="status" data-tone={test.state === "failed" ? "bad" : undefined}>
          {test.state === "testing" && "Saving and testing…"}
          {test.state === "ok" && `Connected${test.version ? ` · v${test.version}` : ""}`}
          {test.state === "failed" &&
            (secret?.kind === "userpass"
              ? `Could not connect — check the address and the ${secret.placeholder ?? "user:password"} format`
              : "Could not connect — check the address and the key")}
        </p>
      </div>
      <Input label="Address">
        <AddressInput scheme={form.scheme} host={form.host} fallback="https" placeholder="https://service.example.com" onChange={(scheme, host) => set({ scheme, host })} />
      </Input>
      <Input label="Address inside your network" help="Aerie asks this one. Leave it empty to use the address above.">
        <AddressInput
          scheme={form.internalScheme}
          host={form.internalUrl}
          fallback="http"
          placeholder="http://192.168.1.50:8181"
          onChange={(internalScheme, internalUrl) => set({ internalScheme, internalUrl })}
        />
      </Input>
    </Section>
  );
}

/** The name. While a service is new, a known name fills in its category and logo. */
export function NameInput({ form, set, presets }: { form: ServiceForm; set: (patch: Partial<ServiceForm>) => void; presets: boolean }) {
  return (
    <Input label="Name">
      <input
        className="input"
        value={form.name}
        placeholder="e.g. Jellyfin"
        onChange={(e) => {
          const name = e.target.value;
          const preset = presets ? matchPreset(name) : null;
          set({
            name,
            ...(preset && {
              cat: form.cat === "stream" ? preset.cat : form.cat,
              icon: form.icon === "dns" ? preset.icon : form.icon,
              logoSlug: form.logoSlug === "" ? preset.logoSlug : form.logoSlug,
            }),
          });
        }}
      />
    </Input>
  );
}
