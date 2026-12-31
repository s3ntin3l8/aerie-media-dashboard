"use client";
// ============================================================
// AERIE — Admin · Services: the list
// Adding and editing a service each have a page (./service).
// ============================================================
import React, { useState } from "react";
import Link from "next/link";
import { useData } from "@/components/portal/DataProvider";
import { Icon } from "@/components/primitives";
import { Toast } from "@/components/modals/Toast";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { AddService, AdminServices } from "@/components/views/admin/AdminServices";
import { AdminFound } from "@/components/views/admin/AdminFound";
import { AdminFrame } from "@/components/views/admin/AdminFrame";
import { AdminHeading } from "@/components/views/admin/AdminHeading";
import { AdminMetrics } from "@/components/views/admin/AdminMetrics";
import { AdminParts } from "@/components/views/admin/AdminParts";
import { useAnnouncement } from "@/lib/admin/announce";
import { listNames, serviceHeading, type ServiceHeading } from "@/lib/admin/serviceList";
import "@/styles/admin-services.css";

function Summary({ answering, checked, down }: ServiceHeading) {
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
      <AdminServices isMobile={isMobile} query={query} />
      <div className="admin-svc-parts">
        <AdminFound />
        <AdminMetrics />
      </div>
      <Toast message={message} />
    </AdminFrame>
  );
}
