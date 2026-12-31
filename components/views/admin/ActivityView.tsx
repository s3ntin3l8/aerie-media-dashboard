"use client";
import React from "react";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { AdminFrame } from "@/components/views/admin/AdminFrame";
import { AdminHeading } from "@/components/views/admin/AdminHeading";
import { AdminParts } from "@/components/views/admin/AdminParts";
import { AdminOperations } from "@/components/views/admin/AdminOperations";

export function ActivityView() {
  const isMobile = useIsMobile();
  return (
    <AdminFrame>
      <AdminParts current="activity" />
      <AdminHeading title="What people changed" sub="Actions taken in Aerie that changed another service, newest first." />
      <AdminOperations isMobile={isMobile} />
    </AdminFrame>
  );
}
