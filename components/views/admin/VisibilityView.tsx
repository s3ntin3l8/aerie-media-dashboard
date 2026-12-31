"use client";
import React from "react";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { AdminFrame } from "@/components/views/admin/AdminFrame";
import { AdminHeading } from "@/components/views/admin/AdminHeading";
import { AdminParts } from "@/components/views/admin/AdminParts";
import { AdminVisibility } from "@/components/views/admin/AdminVisibility";

export function VisibilityView() {
  const isMobile = useIsMobile();
  return (
    <AdminFrame>
      <AdminParts current="visibility" />
      <AdminHeading title="Who sees which service" sub="Choose which services each group finds in Aerie." />
      <AdminVisibility isMobile={isMobile} />
    </AdminFrame>
  );
}
