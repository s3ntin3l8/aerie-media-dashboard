"use client";
// The settings of one service, section by section. Holds no values of its own: the page does.
import React from "react";
import { byUsualAccess } from "@/lib/admin/permissions";
import type { ServiceForm } from "@/lib/admin/serviceForm";
import type { Service } from "@/lib/types";
import { ConnectionSection, type TestState } from "./ConnectionSection";
import { MoreSection } from "./MoreSection";
import { Section, Switch } from "./fields";

export interface ServiceSettingsProps {
  form: ServiceForm;
  set: (patch: Partial<ServiceForm>) => void;
  vis: Record<string, boolean>;
  setVisible: (group: string, visible: boolean) => void;
  groups: { name: string; label?: string | null }[];
  adminGroup: string;
  service: Service | null;
  savedId: string | null;
  adding: boolean;
  lokiConfigured: boolean;
  portainerConfigured: boolean;
  test: TestState;
  onTest: () => void;
  canDetect: boolean;
  detecting: boolean;
  onDetect: () => void;
}

export function ServiceSettings({ form, set, vis, setVisible, groups, adminGroup, service, savedId, adding, test, onTest, ...more }: ServiceSettingsProps) {
  const name = form.name.trim() || "the service";
  const members = groups.filter((g) => g.name !== adminGroup).sort(byUsualAccess);
  const admins = groups.find((g) => g.name === adminGroup);
  return (
    <>
      <ConnectionSection form={form} set={set} savedId={savedId} adding={adding} hasSecret={Boolean(service?.hasSecret)} refused={service?.keyRefused ? service.name : undefined} test={test} onTest={onTest} />

      <Section title="Who sees it" sub={`Whoever sees it here can open it. What they can do there is up to ${name}.`}>
        {members.map((g) => (
          <Switch key={g.name} title={g.label ?? g.name} on={vis[g.name] ?? false} onChange={(v) => setVisible(g.name, v)} />
        ))}
        {admins && <Switch title={admins.label ?? admins.name} desc="Always" on locked />}
      </Section>

      <Section title="How it opens">
        <Switch title="Open inside Aerie" desc="Otherwise it opens in a new tab" on={form.embeddable} onChange={(embeddable) => set({ embeddable })} />
        {form.embeddable && (
          <Switch title="Stay open in the background" desc="Switching back is instant, but it uses memory" on={form.keepAlive} onChange={(keepAlive) => set({ keepAlive })} />
        )}
        <Switch title="Turned on" desc="When off, nobody sees it and Aerie doesn’t ask it for anything" on={form.active} onChange={(active) => set({ active })} />
      </Section>

      <MoreSection form={form} set={set} service={service} savedId={savedId} adding={adding} {...more} />
    </>
  );
}
