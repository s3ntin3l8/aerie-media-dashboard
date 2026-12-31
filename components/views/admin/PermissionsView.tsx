"use client";
import React from "react";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { AdminFrame } from "@/components/views/admin/AdminFrame";
import { AdminHeading } from "@/components/views/admin/AdminHeading";
import { AdminParts } from "@/components/views/admin/AdminParts";
import { AdminPermissions } from "@/components/views/admin/AdminPermissions";

export function PermissionsView() {
  const isMobile = useIsMobile();
  return (
    <AdminFrame>
      <AdminParts current="permissions" />
      <AdminHeading title="Who can do what" sub="Groups come from your sign-in provider. Someone in several groups gets the highest level. Admins can do everything." />
      <AdminPermissions isMobile={isMobile} />
    </AdminFrame>
  );
}
