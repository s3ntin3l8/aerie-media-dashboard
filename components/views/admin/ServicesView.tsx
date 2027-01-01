"use client";
// ============================================================
// AERIE — Admin · Services: the list
// Adding and editing a service each have a page (./service).
// ============================================================
import React, { useState } from "react";
import Link from "next/link";
import { AppLink } from "@/components/portal/AppLink";
import { useData } from "@/components/portal/DataProvider";
import { Icon } from "@/components/primitives";
import { Toast } from "@/components/modals/Toast";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { AddService, AdminServices } from "@/components/views/admin/AdminServices";
import { AdminFound } from "@/components/views/admin/AdminFound";
import { AdminFrame } from "@/components/views/admin/AdminFrame";
import { AdminHeading } from "@/components/views/admin/AdminHeading";
import { AdminMetrics } from "@/components/views/admin/AdminMetrics";
import { AdminSlowdown } from "@/components/views/admin/AdminSlowdown";
import { AdminParts } from "@/components/views/admin/AdminParts";
import { useAnnouncement } from "@/lib/admin/announce";
import { listNames, serviceHeading, type ServiceHeading } from "@/lib/admin/serviceList";
import { servicePagePath } from "@/lib/admin/serviceForm";
import { consequence } from "@/lib/systemProblems";
import type { Service } from "@/lib/types";
import "@/styles/admin-services.css";

function Summary({ answering, checked, down }: Omit<ServiceHeading, "title" | "refused">) {
  return (
    <>
      {answering} of {checked} {checked === 1 ? "service answers" : "services answer"}.
      {down.length > 0 && (
        <>
          {" "}{listNames(down.map((s) => s.name))} {down.length === 1 ? "isn’t" : "aren’t"} responding, which you can look into in{" "}
          <Link href="/system" className="admin-svc-link">System</Link>.
        </>
      )}
    </>
  );
}

/** One card per service that refuses its key, above the list. */
function KeyCards({ services }: { services: Service[] }) {
  return services.map((s) => (
    <section key={s.id} className="admin-svc-key-card" aria-labelledby={`admin-svc-key-${s.id}`}>
      <span aria-hidden="true" className="admin-svc-key-mark"><Icon name="key" size={22} /></span>
      <div>
        <h2 id={`admin-svc-key-${s.id}`}>{s.name} refuses its key</h2>
        <p>{consequence(s, "key")}</p>
      </div>
      <div className="admin-svc-key-actions">
        <Link href={servicePagePath(s.id)} className="btn btn-primary admin-svc-btn">Enter a new key</Link>
        <AppLink app={s.id} className="btn btn-secondary admin-svc-btn">Open {s.name}</AppLink>
      </div>
    </section>
  ));
}

export function ServicesView() {
  const isMobile = useIsMobile();
  const { allServices } = useData();
  const [query, setQuery] = useState("");
  // What happened on a service's page before coming back here.
  const message = useAnnouncement();
  const heading = serviceHeading(allServices);

  return (
    <AdminFrame>
      <AdminParts current="services" />
      <AdminHeading title={heading.title} sub={heading.checked > 0 ? <Summary {...heading} /> : undefined}>
        {!isMobile && (
          <>
            <label className="admin-svc-search">
              <span aria-hidden="true"><Icon name="search" size={18} /></span>
              <input type="search" aria-label="Find a service" placeholder="Find a service" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <AddService label="Add a service" />
          </>
        )}
      </AdminHeading>
      <KeyCards services={heading.refused} />
      <AdminServices isMobile={isMobile} query={query} />
      <div className="admin-svc-parts">
        <AdminFound />
        <AdminMetrics />
        <AdminSlowdown />
      </div>
      <Toast message={message} />
    </AdminFrame>
  );
}
