"use client";
// ============================================================
// AERIE — Admin · Services: one row per service
// A table on desktop; on a phone each row is the link. Everything
// about a service is changed on its own page.
// ============================================================
import React from "react";
import Link from "next/link";
import { useData } from "@/components/portal/DataProvider";
import { Icon } from "@/components/primitives";
import { ServiceLogo } from "@/components/ServiceLogo";
import { connectionOf, type ConnectionKind } from "@/lib/admin/connection";
import { servicePagePath } from "@/lib/admin/serviceForm";
import { filterServices, howItOpens, orderServices, whoSees } from "@/lib/admin/serviceList";
import type { Service } from "@/lib/types";

/** Any other kind gets a dash. */
const ICONS: Partial<Record<ConnectionKind, string>> = { down: "warning", key: "warning", connected: "check" };

function ConnectionText({ service }: { service: Service }) {
  const connection = connectionOf(service);
  if (!connection) {
    return (
      <span className="admin-svc-connection">
        <span aria-hidden="true">–</span>
        <span className="sr-only">Nothing to check</span>
      </span>
    );
  }
  return (
    <span className="admin-svc-connection" data-kind={connection.kind} data-tone={connection.tone}>
      <span aria-hidden="true" className="admin-svc-mark"><Icon name={ICONS[connection.kind] ?? "remove"} size={16} /></span>
      {connection.text}
    </span>
  );
}

export function AddService({ label }: { label: string }) {
  return (
    <Link href="/admin/services/new" className="btn btn-secondary admin-svc-btn">
      <span aria-hidden="true"><Icon name="add" size={16} /></span> {label}
    </Link>
  );
}

export function AdminServices({ isMobile, query = "" }: { isMobile: boolean; query?: string }) {
  // Admin sees the FULL list (incl. inactive); every other surface gets active-only via useData().services.
  const { allServices, groups, visibility, adminGroup } = useData();
  const shown = filterServices(orderServices(allServices), isMobile ? "" : query);

  if (isMobile) {
    return (
      <section aria-labelledby="admin-svc-title">
        <div className="admin-svc-head">
          <h2 id="admin-svc-title">Services</h2>
          <AddService label="Add" />
        </div>
        <ul className="admin-svc-list">
          {shown.map((s) => (
            <li key={s.id}>
              <Link href={servicePagePath(s.id)}>
                <span aria-hidden="true" className="admin-svc-logo"><ServiceLogo service={s} size={36} radius={10} /></span>
                <span className="admin-svc-list-text">
                  <strong>{s.name}</strong>
                  <ConnectionText service={s} />
                </span>
                <span aria-hidden="true"><Icon name="chevron_right" size={20} /></span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  if (shown.length === 0) {
    return allServices.length === 0 ? null : <p className="admin-svc-note">No services match.</p>;
  }

  return (
    <div className="aerie-x-scroll">
      <table className="admin-svc-table" aria-label="Services">
        <thead>
          <tr>
            <th>Service</th>
            <th>Connection</th>
            <th>Who sees it</th>
            <th>Opens</th>
            <th><span className="sr-only">Settings</span></th>
          </tr>
        </thead>
        <tbody>
          {shown.map((s) => (
            <tr key={s.id}>
              <td>
                <span className="admin-svc-name">
                  <span aria-hidden="true" className="admin-svc-logo"><ServiceLogo service={s} size={40} radius={10} /></span>
                  <strong>{s.name}</strong>
                </span>
              </td>
              <td><ConnectionText service={s} /></td>
              <td>{whoSees(s, groups, visibility, adminGroup)}</td>
              <td className="admin-svc-quiet">{howItOpens(s)}</td>
              <td className="admin-svc-end">
                <Link href={servicePagePath(s.id)} className="btn btn-secondary admin-svc-btn" aria-label={`Settings for ${s.name}`}>
                  Settings
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
