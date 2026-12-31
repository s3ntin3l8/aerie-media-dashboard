"use client";
import React from "react";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { AdminFrame } from "@/components/views/admin/AdminFrame";
import { AdminHeading } from "@/components/views/admin/AdminHeading";
import { AdminParts } from "@/components/views/admin/AdminParts";
import { AdminMembers } from "@/components/views/admin/AdminMembers";

export function PeopleView() {
  const isMobile = useIsMobile();
  return (
    <AdminFrame>
      <AdminParts current="people" />
      <AdminHeading title="Whose requests need an OK?" sub="Requests approved automatically start downloading straight away. The others wait for an OK in Requests." />
      <AdminMembers isMobile={isMobile} />
    </AdminFrame>
  );
}
