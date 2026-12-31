"use client";
// ============================================================
// AERIE — Admin · Services: the list
// Adding and editing a service each have a page (./service).
// ============================================================
import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Service } from "@/lib/types";
import { Icon } from "@/components/primitives";
import { Toast } from "@/components/modals/Toast";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { AdminServices } from "@/components/views/admin/AdminServices";
import { AdminFrame } from "@/components/views/admin/AdminFrame";
import { AdminHeading } from "@/components/views/admin/AdminHeading";
import { AdminParts } from "@/components/views/admin/AdminParts";
import { useAnnouncement } from "@/lib/admin/announce";

export function ServicesView() {
  const router = useRouter();
  const isMobile = useIsMobile();
  // What happened on a service's page before coming back here.
  const message = useAnnouncement();
  const openService = (s: Service) => router.push(`/s/${s.id}`);

  return (
    <AdminFrame>
      <AdminParts current="services" />
      <AdminHeading title="Services" sub="What Aerie connects to, and the key for each.">
        <Link href="/admin/services/new" className="btn btn-primary" style={{ textDecoration: "none" }}>
          <Icon name="add" size={15} /> Add service
        </Link>
      </AdminHeading>
      <AdminServices isMobile={isMobile} onOpenService={openService} />
      <Toast message={message} />
    </AdminFrame>
  );
}
