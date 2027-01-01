"use client";
// More: what is rarely needed, folded away. Each fold says what it holds.
import React, { useEffect, useState } from "react";
import { Heartbeat, StatusDot, catColor } from "@/components/primitives";
import { CatPicker } from "@/components/modals/ModalShell";
import { IconPicker } from "@/components/modals/IconPicker";
import { usePortal } from "@/components/portal/PortalProvider";
import { CAT } from "@/lib/categories";
import { serviceSlug, type ServiceForm } from "@/lib/admin/serviceForm";
import type { Category, Service } from "@/lib/types";
import { Fold, Glyph, Input, Section, Switch } from "./fields";
import { NameInput } from "./ConnectionSection";
import { BusyButton } from "@/components/BusyButton";
import { Loading, Skeleton } from "@/components/Skeleton";
import "@/styles/placeholders.css";

interface GatusEndpoint { key: string; name: string; group?: string }

function GatusEndpointPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [endpoints, setEndpoints] = useState<GatusEndpoint[] | "failed" | null>(null);

  useEffect(() => {
    let ignore = false;
    fetch("/api/gatus-endpoints")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: GatusEndpoint[]) => { if (!ignore) setEndpoints(data); })
      .catch(() => { if (!ignore) setEndpoints("failed"); });
    return () => { ignore = true; };
  }, []);

  if (!endpoints) {
    return (
      <Loading label="Loading Gatus endpoints…">
        <div className="ph-field">
          <Skeleton w={110} h={14} radius={6} />
          <Skeleton w="100%" h={42} radius={10} />
        </div>
      </Loading>
    );
  }
  if (endpoints === "failed") return <p className="svc-help" role="alert">The Gatus endpoints couldn’t be read.</p>;
  if (endpoints.length === 0) return <p className="svc-help">No Gatus endpoints found — configure Gatus first.</p>;
  const orphan = value && !endpoints.some((e) => e.key === value) ? value : null;
  return (
    <Input label="Gatus endpoint">
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Auto-detect (by name)</option>
        {orphan && <option value={orphan}>{orphan} (stored — not in current list)</option>}
        {endpoints.map((ep) => (
          <option key={ep.key} value={ep.key}>{ep.group ? `${ep.group} / ${ep.name}` : ep.name}</option>
        ))}
      </select>
    </Input>
  );
}

const SIGN_IN = { "": "None set", basic: "HTTP Basic (service account)", bearer: "Bearer JWT (client-credentials)", remove: "Will be removed when you save" };

export function MoreSection({ form, set, service, savedId, adding, lokiConfigured, portainerConfigured, canDetect, detecting, onDetect }: {
  form: ServiceForm;
  set: (patch: Partial<ServiceForm>) => void;
  service: Service | null;
  savedId: string | null;
  adding: boolean;
  lokiConfigured: boolean;
  portainerConfigured: boolean;
  canDetect: boolean;
  detecting: boolean;
  onDetect: () => void;
}) {
  const { favorites, toggleFavorite } = usePortal();
  const stored = service?.forwardAuthConfig;
  const signIn = form.forwardAuthMethod;
  const fields = signIn === "basic" || signIn === "bearer";

  const checks = [
    form.monitoringKey ? "Gatus endpoint chosen" : "Gatus finds it by name",
    lokiConfigured && "logs on",
    portainerConfigured && `container “${form.containerName || savedId || serviceSlug(form.name)}”`,
  ].filter(Boolean).join(", ");

  return (
    <Section title="More" sub="Rarely needed.">
      <Fold title={adding ? "Category and logo" : "Name and logo"} summary={[!adding && form.name, CAT[form.cat as Category]?.label].filter(Boolean).join(", ")}>
        {!adding && <NameInput form={form} set={set} presets={false} />}
        <div className="svc-field">
          <span className="svc-label">Category</span>
          <CatPicker value={form.cat} onChange={(cat) => set({ cat })} />
        </div>
        <div className="svc-field">
          <span className="svc-label">Logo</span>
          <IconPicker value={form.logoSlug} onChange={(logoSlug) => set({ logoSlug })} catColor={catColor(form.cat as Category)} />
        </div>
      </Fold>

      <Fold title="Sign-in for the open app" summary={SIGN_IN[signIn]}>
        <Input label="Forward-auth" help="For an app behind an authentik outpost. This is apart from the key above, so a service can have both.">
          <select className="input" value={signIn} onChange={(e) => set({ forwardAuthMethod: e.target.value as ServiceForm["forwardAuthMethod"] })}>
            <option value="">{stored ? "Leave unchanged" : "Not behind forward-auth"}</option>
            <option value="bearer">{SIGN_IN.bearer}</option>
            <option value="basic">{SIGN_IN.basic}</option>
            {savedId !== null && <option value="remove">Remove forward-auth</option>}
          </select>
        </Input>
        {fields && (
          <>
            {signIn === "bearer" && (
              <>
                <Input label="Token URL">
                  <input className="input svc-mono" value={form.forwardAuthTokenUrl} onChange={(e) => set({ forwardAuthTokenUrl: e.target.value })} placeholder="https://authentik.example.com/application/o/token/" />
                </Input>
                <Input label="Client ID">
                  <input className="input svc-mono" value={form.forwardAuthClientId} onChange={(e) => set({ forwardAuthClientId: e.target.value })} placeholder="proxy provider client_id" />
                </Input>
              </>
            )}
            <Input label="Service account">
              <input className="input svc-mono" autoComplete="off" value={form.forwardAuthUsername} onChange={(e) => set({ forwardAuthUsername: e.target.value })} placeholder="service-account username" />
            </Input>
            <Input label="App password">
              <input
                className="input svc-mono"
                type="password"
                autoComplete="new-password"
                value={form.forwardAuthPassword}
                onChange={(e) => set({ forwardAuthPassword: e.target.value })}
                placeholder={stored ? "•••••••• saved" : "app password"}
              />
            </Input>
            {signIn === "bearer" && (
              <Input label="Scope" help="Optional — defaults to openid.">
                <input className="input svc-mono" value={form.forwardAuthScope} onChange={(e) => set({ forwardAuthScope: e.target.value })} placeholder="openid" />
              </Input>
            )}
          </>
        )}
      </Fold>

      <Fold title="Checks, logs and restart" summary={checks}>
        <GatusEndpointPicker value={form.monitoringKey} onChange={(monitoringKey) => set({ monitoringKey })} />
        {service && service.status !== "unknown" && (
          <div className="svc-beats">
            <Heartbeat beats={service.beats.slice(-22)} h={18} barW={3} />
            <span>
              <StatusDot status={service.status} size={7} /> {service.uptime.toFixed(2)}% · {service.ms}ms
            </span>
          </div>
        )}
        {lokiConfigured && (
          <Input label="Loki query" help="Optional — which lines the log viewer shows.">
            <input
              className="input svc-mono"
              value={form.lokiQuery}
              onChange={(e) => set({ lokiQuery: e.target.value })}
              placeholder={`{container="${savedId ?? (serviceSlug(form.name) || "service")}"}`}
            />
          </Input>
        )}
        {portainerConfigured && (
          <>
            <Input label="Container name" help="Optional — only if it differs from the service's id.">
              <input className="input svc-mono" value={form.containerName} onChange={(e) => set({ containerName: e.target.value })} placeholder="e.g. jellyfin" />
            </Input>
            <Input label="Endpoint id" help="The Portainer environment.">
              <input className="input svc-mono" value={form.portainerEndpointId} onChange={(e) => set({ portainerEndpointId: e.target.value })} placeholder="auto" />
            </Input>
          </>
        )}
      </Fold>

      <Fold title="Dashboard" summary={form.central ? "Shown in the spotlight" : "Not shown in the spotlight"}>
        <Switch title="Show in the spotlight" desc="The quick-launch row at the top of the dashboard" on={form.central} onChange={(central) => set({ central })} />
        {form.central && (
          <Input label="Spotlight label" help="A short verb, for example Stream or Requests.">
            <input className="input" maxLength={16} value={form.centralLabel} onChange={(e) => set({ centralLabel: e.target.value })} placeholder="Stream" />
          </Input>
        )}
        {savedId !== null && (
          <Switch title="Pin to rail" desc="Only for you, saved at once" on={favorites.includes(savedId)} onChange={() => toggleFavorite(savedId)} saves />
        )}
      </Fold>

      <Fold title="Version and note" summary={[form.version, form.note && `“${form.note}”`].filter(Boolean).join(", ") || "Not set"}>
        <div className="svc-field">
          <div className="svc-key">
            <label>
              <span>Version</span>
              <input className="input svc-mono" value={form.version} onChange={(e) => set({ version: e.target.value })} placeholder="1.0.0" />
            </label>
            <BusyButton data-changes className="btn btn-secondary" onClick={onDetect} busy={detecting} busyText="Asking" disabled={!canDetect} title="Auto-detect version from service API">
              <Glyph name="auto_awesome" size={16} /> Detect
            </BusyButton>
          </div>
        </div>
        <Input label="Note" help="Shown to admins only.">
          <input className="input" value={form.note} onChange={(e) => set({ note: e.target.value })} placeholder="What is this service for?" />
        </Input>
      </Fold>

      <Switch
        title="Accept a self-signed certificate"
        desc="Skips the certificate check. Only for hosts inside your network that you trust."
        on={form.insecureTls}
        onChange={(insecureTls) => set({ insecureTls })}
      />
    </Section>
  );
}
