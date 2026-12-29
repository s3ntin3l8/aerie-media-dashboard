"use client";
// What /requests shows. People with `approvals` read get the inbox, and their own list at
// ?view=yours; everyone else only has their own, whatever the address says.
import React from "react";
import { usePortal } from "@/components/portal/PortalProvider";
import { InboxView } from "@/components/views/requests/InboxView";
import { MyRequestsView } from "@/components/views/requests/MyRequestsView";
import { RequestsSwitch } from "@/components/views/requests/RequestsSwitch";
import { atLeast } from "@/lib/auth/sections";

export function RequestsScreen({ yours }: { yours: boolean }) {
  const { levels } = usePortal();
  if (!atLeast(levels, "approvals", "read")) return <MyRequestsView />;
  return yours ? <MyRequestsView switcher={<RequestsSwitch yours />} /> : <InboxView />;
}
