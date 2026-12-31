"use client";
// What /requests shows. People with `approvals` read get the inbox, everyone's earlier requests at
// ?view=earlier, and their own list at ?view=yours if they have `requests` read too; everyone else
// only has their own, whatever the address says.
import React from "react";
import { usePortal } from "@/components/portal/PortalProvider";
import { EarlierView } from "@/components/views/requests/EarlierView";
import { InboxView } from "@/components/views/requests/InboxView";
import { MyRequestsView } from "@/components/views/requests/MyRequestsView";
import { RequestsSwitch, type RequestsViewName } from "@/components/views/requests/RequestsSwitch";
import { atLeast } from "@/lib/auth/sections";

export function RequestsScreen({ view }: { view: RequestsViewName }) {
  const { levels } = usePortal();
  if (!atLeast(levels, "approvals", "read")) return <MyRequestsView />;
  if (view === "earlier") return <EarlierView />;
  return view === "yours" && atLeast(levels, "requests", "read") ? <MyRequestsView switcher={<RequestsSwitch view="yours" />} /> : <InboxView />;
}
