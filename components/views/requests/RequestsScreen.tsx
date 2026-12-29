"use client";
// What /requests shows. People with `approvals` read get the approval view until its inbox exists,
// and their own list at ?view=yours; everyone else only has their own.
import React from "react";
import { usePortal } from "@/components/portal/PortalProvider";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { MobileRequests } from "@/components/mobile/screens/MobileRequests";
import { Requests } from "@/components/views/Requests";
import { MyRequestsView } from "@/components/views/requests/MyRequestsView";
import { atLeast } from "@/lib/auth/sections";

export function RequestsScreen({ yours }: { yours: boolean }) {
  const { levels } = usePortal();
  const phone = useIsMobile();
  if (yours || !atLeast(levels, "approvals", "read")) return <MyRequestsView />;
  return phone ? <MobileRequests /> : <Requests />;
}
