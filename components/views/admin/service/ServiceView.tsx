"use client";
// ============================================================
// AERIE — Admin · one service, and adding one
// The page keeps only what the person changed, on top of the service
// as the latest snapshot has it: a poll updates every other field and
// never resets a changed one.
// ============================================================
import React, { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { deleteService, detectServiceVersion, probeServiceVersion, testStoredConnection } from "@/app/(portal)/admin/actions";
import { useData, usePatchData, useRefresh } from "@/components/portal/DataProvider";
import { ModalShell } from "@/components/modals/ModalShell";
import { Toast } from "@/components/modals/Toast";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { AdminFrame } from "@/components/views/admin/AdminFrame";
import { AdminPlex } from "@/components/views/admin/AdminPlex";
import { announce, useAnnouncement } from "@/lib/admin/announce";
import { isVisible } from "@/lib/visibility";
import {
  BLANK_SERVICE, formFromService, internalAddress, newVisibility, savedService, serviceSlug, type ServiceForm,
} from "@/lib/admin/serviceForm";
import type { Service } from "@/lib/types";
import type { TestState } from "./ConnectionSection";
import { saveService } from "./saveService";
import { BackToServices, ServiceHeader } from "./ServiceHeader";
import { ServiceSettings } from "./ServiceSettings";
import { SERVICE_PANEL_ID, ServiceTabList, serviceTabId, type ServiceTab } from "./ServiceTabs";
import { useUnsavedGuard } from "./useUnsavedGuard";
import "@/styles/admin-service.css";

/** `edits` without the values that `gone` says are no longer a change. */
function without<T extends object>(edits: T, gone: (key: keyof T) => boolean): T {
  return Object.fromEntries(Object.entries(edits).filter(([k]) => !gone(k as keyof T))) as T;
}

export function ServiceView({ id, prefill }: {
  /** Absent on the page for adding a service. */
  id?: string;
  prefill?: Partial<ServiceForm>;
}) {
  const router = useRouter();
  const { allServices, groups, visibility, adminGroup, lokiConfigured = false, portainerConfigured = false } = useData();
  const refresh = useRefresh();
  const patchData = usePatchData();
  const message = useAnnouncement();
  const adding = id === undefined;

  // A new service saved by "Test" is edited from then on, whatever its name becomes.
  const [added, setAdded] = useState<Service | null>(null);
  const savedId = id ?? added?.id ?? null;
  const service = savedId === null ? null : (allServices.find((s) => s.id === savedId) ?? added);

  const [edits, setEdits] = useState<Partial<ServiceForm>>({});
  const [visEdits, setVisEdits] = useState<Record<string, boolean>>({});
  const base: ServiceForm = service ? formFromService(service) : { ...BLANK_SERVICE, ...prefill };
  const form: ServiceForm = { ...base, ...edits };
  const baseVis = service
    ? // A group without a rule of its own follows the category, here as everywhere else.
      {
        ...Object.fromEntries(groups.map((g) => [g.name, isVisible(service, { role: "user", groups: [g.name] }, visibility)])),
        [adminGroup]: true,
      }
    : newVisibility(groups, adminGroup, form.cat);
  const vis: Record<string, boolean> = { ...baseVis, ...visEdits };
  const dirty = Object.keys(edits).length > 0 || Object.keys(visEdits).length > 0;

  const set = (patch: Partial<ServiceForm>) =>
    setEdits((current) => without({ ...current, ...patch }, (k) => ({ ...current, ...patch })[k] === base[k]));
  const setVisible = (group: string, visible: boolean) =>
    setVisEdits((current) => without({ ...current, [group]: visible }, (g) => g === group && visible === Boolean(baseVis[group])));

  const [busy, setBusy] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [asksRemoval, setAsksRemoval] = useState(false);
  const [test, setTest] = useState<TestState>({ state: "idle" });
  const [detecting, setDetecting] = useState(false);
  const guard = useUnsavedGuard(dirty && !removed);
  // A save can finish after the page was left: the one arrived at is listening by then.
  const onScreen = useRef(true);
  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);
  // Plex has a second tab, for maintenance, once it has a key.
  const tabbed = service?.id === "plex" && Boolean(service.hasSecret);
  const asked = useSearchParams()?.get("tab");
  // A key saved while on the settings must not move the person away from them.
  const [firstTab] = useState<ServiceTab>(tabbed ? "maintenance" : "settings");
  const tab: ServiceTab = !tabbed ? "settings" : asked === "settings" || asked === "maintenance" ? asked : firstTab;
  const phone = useIsMobile();
  const canSave = form.name.trim() !== "" && form.host.trim() !== "" && !busy;

  /** Saves what is on screen and shows it at once. Returns the id, or null after saying why not. */
  const persist = async (): Promise<string | null> => {
    const sent = { form, vis };
    const result = await saveService({ id: savedId, ...sent, groups, adminGroup });
    if ("error" in result) {
      announce(result.error);
      if (result.savedId) {
        // Only part of it was written, so the next snapshot says what. A new service is edited
        // from here on, and what was chosen for it stays chosen, still to be saved.
        if (savedId === null) {
          setAdded(savedService(result.savedId, { ...sent.form, apiKey: "", forwardAuthMethod: "" }, null, portainerConfigured));
          setVisEdits((current) => ({ ...sent.vis, ...current }));
        }
        refresh();
      }
      return null;
    }
    const next = savedService(result.id, sent.form, service, portainerConfigured);
    if (adding) setAdded(next);
    patchData((s) => ({
      ...s,
      services: s.services.some((x) => x.id === result.id) ? s.services.map((x) => (x.id === result.id ? next : x)) : [...s.services, next],
      visibility: [
        ...s.visibility.filter((v) => v.serviceId !== result.id),
        ...groups.map((g) => ({ serviceId: result.id, groupName: g.name, visible: g.name === adminGroup || Boolean(sent.vis[g.name]) })),
      ],
    }));
    // Keep what was typed while the save was under way.
    setEdits((current) => without(current, (k) => current[k] === sent.form[k]));
    setVisEdits((current) => without(current, (g) => current[g] === sent.vis[g]));
    return result.id;
  };

  const save = async () => {
    if (!canSave) return;
    setBusy(true);
    const writtenId = await persist();
    setBusy(false);
    if (!writtenId) return;
    const name = form.name.trim();
    if (adding) guard.go(() => router.push("/admin"));
    refresh();
    // Auto-detect the version when none was entered and there is a key to ask with.
    if (!form.version && (form.apiKey.trim() || !adding)) {
      const detected = await detectServiceVersion(writtenId);
      if (detected) {
        refresh();
        announce(adding ? `${name} added — v${detected} detected` : `Saved — v${detected} detected`, adding && onScreen.current);
        return;
      }
    }
    announce(adding ? `${name} added to the portal` : `Saved changes to ${name}`, adding && onScreen.current);
  };

  // Test what is stored, so it is exactly what the server will use: save first.
  const saveAndTest = async () => {
    setTest({ state: "testing" });
    setBusy(true);
    const writtenId = await persist();
    setBusy(false);
    if (!writtenId) return setTest({ state: "failed" });
    if (savedId === null) announce(`${form.name.trim()} saved — testing connection…`);
    refresh();
    const version = await testStoredConnection(writtenId).catch(() => null);
    setTest(version === null ? { state: "failed" } : { state: "ok", version });
  };

  const detect = async () => {
    setDetecting(true);
    try {
      let version: string | null;
      if (savedId !== null && !form.apiKey) {
        version = await detectServiceVersion(savedId);
        if (version) refresh();
      } else {
        const address = internalAddress(form) ?? `${form.scheme}://${form.host}`;
        version = await probeServiceVersion(address, form.apiKey, serviceSlug(form.name), form.insecureTls);
      }
      if (version) set({ version });
    } finally {
      setDetecting(false);
    }
  };

  const remove = async (s: Service) => {
    setAsksRemoval(false);
    setRemoved(true);
    try {
      await deleteService(s.id);
    } catch {
      setRemoved(false);
      announce(`${s.name} couldn't be removed. Try again.`);
      return;
    }
    patchData((snap) => ({ ...snap, services: snap.services.filter((x) => x.id !== s.id) }));
    announce(`${s.name} removed`, true);
    guard.go(() => router.push("/admin"));
    refresh();
  };

  const discard = () => {
    setEdits({});
    setVisEdits({});
    setTest({ state: "idle" });
  };

  if (!adding && !service) {
    return (
      <AdminFrame>
        <BackToServices />
        {!removed && <p className="svc-help">This service is no longer here.</p>}
        <Toast message={message} />
      </AdminFrame>
    );
  }

  return (
    <AdminFrame>
      <div className="svc-page">
        <ServiceHeader service={service} logo={{ icon: form.icon, cat: form.cat as Service["cat"], logoSlug: form.logoSlug || undefined }} lokiConfigured={lokiConfigured} onMessage={announce} />
        {tabbed && <ServiceTabList open={tab} unsaved={dirty} />}
        {/* One element for every service, so the tabs appearing doesn't remount the settings. */}
        <div className="svc-panel" {...(tabbed ? { id: SERVICE_PANEL_ID, role: "tabpanel", "aria-labelledby": serviceTabId(tab) } : {})}>
          {tab === "maintenance" ? (
            <AdminPlex isMobile={phone} flash={announce} />
          ) : (
            <>
              <ServiceSettings
                form={form}
                set={set}
                vis={vis}
                setVisible={setVisible}
                groups={groups}
                adminGroup={adminGroup}
                service={service}
                savedId={savedId}
                adding={adding}
                lokiConfigured={lokiConfigured}
                portainerConfigured={portainerConfigured}
                test={test}
                onTest={saveAndTest}
                canDetect={savedId !== null || form.host.trim() !== ""}
                detecting={detecting}
                onDetect={detect}
              />
              <div className="svc-footer">
                {service && (
                  <button type="button" data-changes className="svc-remove" onClick={() => setAsksRemoval(true)}>
                    Remove {service.name} from Aerie
                  </button>
                )}
                <div className="svc-footer-actions btn-foot">
                  <button type="button" className="btn btn-secondary" onClick={discard} disabled={!dirty || busy}>Discard</button>
                  <button type="button" data-changes className="btn btn-primary" onClick={save} disabled={!canSave}>Save</button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {asksRemoval && service && (
        <ModalShell
          open
          onClose={() => setAsksRemoval(false)}
          accent="var(--error)"
          icon="delete"
          title={`Remove ${service.name}?`}
          sub="Its settings and stored key are deleted from Aerie. The app itself isn't touched."
          width={440}
          footer={(
            <>
              <button type="button" className="btn btn-secondary btn-sm" style={{ marginLeft: "auto" }} onClick={() => setAsksRemoval(false)}>Cancel</button>
              <button type="button" data-changes className="btn btn-danger btn-sm" onClick={() => remove(service)}>Remove</button>
            </>
          )}
        />
      )}
      {guard.asking && (
        <ModalShell
          open
          onClose={guard.stay}
          icon="edit"
          title="Leave without saving?"
          sub="What you changed on this page will be lost."
          width={440}
          footer={(
            <>
              <button type="button" className="btn btn-secondary btn-sm" style={{ marginLeft: "auto" }} onClick={guard.stay}>Stay here</button>
              <button type="button" className="btn btn-danger btn-sm" onClick={guard.leave}>Leave</button>
            </>
          )}
        />
      )}
      <Toast message={message} />
    </AdminFrame>
  );
}
