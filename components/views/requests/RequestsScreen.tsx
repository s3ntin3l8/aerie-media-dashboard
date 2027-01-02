"use client";
// What /requests shows. People with `approvals` read get the inbox, everyone's decided requests at
// ?view=everyone (?status narrows them), and their own list at ?view=yours if they have `requests` read too; everyone else
// only has their own, whatever the address says.
import React from "react";
import { usePortal } from "@/components/portal/PortalProvider";
import { EveryoneView } from "@/components/views/requests/EveryoneView";
import { InboxView } from "@/components/views/requests/InboxView";
import { MyRequestsView } from "@/components/views/requests/MyRequestsView";
import { RequestsSwitch, type RequestsViewName } from "@/components/views/requests/RequestsSwitch";
import { atLeast } from "@/lib/auth/sections";
import type { EarlierStatus } from "@/lib/media/earlierTypes";

export function RequestsScreen({ view, status }: { view: RequestsViewName; status?: EarlierStatus }) {
  const { levels } = usePortal();
  if (!atLeast(levels, "approvals", "read")) return <MyRequestsView />;
  if (view === "everyone") return <EveryoneView status={status} />;
  return view === "yours" && atLeast(levels, "requests", "read") ? <MyRequestsView switcher={<RequestsSwitch view="yours" />} /> : <InboxView />;
}
