"use client";
import React, { startTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { usePortal } from "@/components/portal/PortalProvider";
import { Icon } from "@/components/primitives";
import { AdminFrame } from "@/components/views/admin/AdminFrame";
import { AdminHeading } from "@/components/views/admin/AdminHeading";
import { AdminParts } from "@/components/views/admin/AdminParts";
import { AdminPermissions } from "@/components/views/admin/AdminPermissions";

export function PermissionsView() {
  const isMobile = useIsMobile();
  const router = useRouter();
  const { toggleRole } = usePortal();
  const [adding, setAdding] = useState(false);

  // A member has no Admin, so the preview starts at Discover. The account menu ends it. One
  // transition, so this page isn't shown as "not found" on the way out.
  const preview = () =>
    startTransition(() => {
      router.push("/");
      toggleRole();
    });

  const actions = (
    <>
      <button type="button" className="btn btn-secondary" onClick={preview}>
        <Icon name="visibility" size={16} /> See Aerie as a member
      </button>
      <button type="button" className="btn btn-secondary" onClick={() => setAdding(true)}>
        <Icon name="add" size={16} /> Add a group
      </button>
    </>
  );

  return (
    <AdminFrame>
      <AdminParts current="permissions" />
      <AdminHeading title="Who can do what" sub="Groups come from your sign-in provider. Someone in several groups gets the highest level. Admins can do everything.">
        {!isMobile && actions}
      </AdminHeading>
      <AdminPermissions isMobile={isMobile} adding={adding} onCloseAdd={() => setAdding(false)} />
      {/* On a phone the groups come first, as the pictures have it. */}
      {isMobile && <div className="aerie-admin-actions">{actions}</div>}
    </AdminFrame>
  );
}
