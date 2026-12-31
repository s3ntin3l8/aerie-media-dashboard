"use client";
import React from "react";
import Link from "next/link";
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
      <AdminHeading
        title="Whose requests need an OK?"
        sub={
          isMobile ? undefined : (
            <>
              Automatic requests start downloading straight away. The others wait for you in <Link href="/requests">Requests</Link>.
            </>
          )
        }
      />
      <AdminMembers isMobile={isMobile} />
    </AdminFrame>
  );
}
