"use client";
// Asks before a service's container is restarted through Portainer, then does it.
import React, { useTransition } from "react";
import { restartServiceContainer } from "@/app/(portal)/admin/actions";
import { useRefresh } from "@/components/portal/DataProvider";
import { ModalShell } from "@/components/modals/ModalShell";
import { Icon } from "@/components/primitives";
import type { Service } from "@/lib/types";
import { BusyButton } from "@/components/BusyButton";

const CODE: React.CSSProperties = { fontFamily: "var(--font-mono)", color: "var(--on-surface)" };

export function RestartServiceDialog({ service, onClose, onResult }: { service: Service; onClose: () => void; onResult: (message: string, tone: "ok" | "failed") => void }) {
  const refresh = useRefresh();
  const [restarting, startRestart] = useTransition();
  const restart = () => {
    startRestart(async () => {
      try {
        await restartServiceContainer(service.id);
        onClose();
        refresh();
        onResult(`Restarting ${service.name}…`, "ok");
      } catch (e) {
        onClose();
        onResult(e instanceof Error ? e.message : `Failed to restart ${service.name}`, "failed");
      }
    });
  };
  return (
    <ModalShell
      open
      onClose={onClose}
      accent="var(--error)"
      logoSlug={service.logoSlug || undefined}
      icon={service.logoSlug ? undefined : "restart_alt"}
      title={`Restart ${service.name}?`}
      sub="Bounces the service's container via Portainer."
      width={440}
      footer={(
        <>
          <button onClick={onClose} className="btn btn-secondary btn-sm" style={{ marginLeft: "auto" }}>Cancel</button>
          <BusyButton data-changes onClick={restart} busy={restarting} busyText="Restarting" className="btn btn-danger btn-sm">
            <Icon name="restart_alt" size={15} /> Restart
          </BusyButton>
        </>
      )}
    >
      <div style={{ padding: "18px 20px", fontSize: 13, color: "var(--on-surface-variant)", lineHeight: 1.5 }}>
        The container <code style={CODE}>{service.containerName || service.id}</code> will be restarted
        {service.portainerEndpointId
          ? <> on Portainer endpoint <code style={CODE}>{service.portainerEndpointId}</code></>
          : <> on its Portainer endpoint (auto-detected)</>}.
        Any in-flight activity on this service may be interrupted.
      </div>
    </ModalShell>
  );
}
