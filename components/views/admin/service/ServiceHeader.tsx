"use client";
// The top of a service's page: the link back, what it is, how the connection is, and what can
// be done with it right now. A part of its own, so a page with tabs can keep it above them.
import React, { useState } from "react";
import Link from "next/link";
import { AppLink } from "@/components/portal/AppLink";
import { Glyph } from "./fields";
import { ServiceLogo } from "@/components/ServiceLogo";
import { LogsModal } from "@/components/modals/LogsModal";
import { RestartServiceDialog } from "@/components/views/admin/RestartServiceDialog";
import { connectionOf, type ConnectionTone } from "@/lib/admin/connection";
import type { Service } from "@/lib/types";

const TONE_ICON: Record<ConnectionTone, string> = { bad: "warning", warn: "warning", good: "check_circle", quiet: "info" };

export function BackToServices() {
  return (
    <Link href="/admin" className="svc-back">
      <Glyph name="chevron_left" size={20} /> Services
    </Link>
  );
}

export function ServiceHeader({ service, logo, lokiConfigured, onMessage }: {
  /** Absent until a new service has been saved once. */
  service: Service | null;
  /** The looks of a service that doesn't exist yet. */
  logo: Pick<Service, "icon" | "cat" | "logoSlug">;
  lokiConfigured: boolean;
  onMessage: (message: string, tone: "ok" | "failed") => void;
}) {
  const [logs, setLogs] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const connection = service && connectionOf(service);
  const look = service ?? logo;

  return (
    <>
      <BackToServices />
      <header className="svc-head">
        {/* Remounted per logo, so a logo that failed to load doesn't stick to the next one. */}
        <ServiceLogo key={look.logoSlug ?? ""} service={look} size={64} radius={16} />
        <div className="svc-head-text">
          <h1>{service ? service.name : "Add a service"}</h1>
          {connection ? (
            <p className="svc-connection" data-tone={connection.tone}>
              <Glyph name={TONE_ICON[connection.tone]} size={18} /> {connection.text}
            </p>
          ) : (
            !service && <p>Register a self-hosted app so it appears on the portal.</p>
          )}
        </div>
        {service && (
          <div className="svc-head-actions">
            <AppLink app={service.id} from={`${service.name} settings`} className="btn btn-secondary">Open</AppLink>
            {lokiConfigured && (
              <button type="button" className="btn btn-secondary" onClick={() => setLogs(true)}>View logs</button>
            )}
            {service.canRestart && (
              <button type="button" data-changes className="btn btn-secondary" onClick={() => setRestarting(true)}>Restart</button>
            )}
          </div>
        )}
      </header>
      {service && logs && (
        <LogsModal open serviceId={service.id} serviceName={service.name} logoSlug={service.logoSlug} onClose={() => setLogs(false)} />
      )}
      {service && restarting && <RestartServiceDialog service={service} onClose={() => setRestarting(false)} onResult={onMessage} />}
    </>
  );
}
