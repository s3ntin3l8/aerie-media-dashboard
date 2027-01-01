import React from "react";
import { headers } from "next/headers";
import { PortalProvider } from "@/components/portal/PortalProvider";
import { MessageProvider } from "@/components/portal/MessageProvider";
import { DataProvider } from "@/components/portal/DataProvider";
import { MobileShell } from "@/components/mobile/MobileShell";
import { MobileProvider } from "@/components/mobile/MobileProvider";
import { getSessionUser } from "@/lib/session";
import { getSectionLevels } from "@/lib/auth/permissions";
import { getSnapshotFast } from "@/lib/data/snapshot";
import { scrubForMember } from "@/lib/data/scrub";
import { dismissalsFor } from "@/lib/data/dismissals";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { getFavorites, getDashboards } from "@/lib/integrations/registry";
import { isMobileUserAgent } from "@/lib/viewport";
import { authConfigured } from "@/lib/env";
import "@/styles/shell.css";
import "@/styles/system.css";
import "@/styles/status.css";
import "@/styles/request-dialog.css";
import "@/styles/streams.css";
import "@/styles/offline.css";
import "@/styles/title-link.css";
import "@/styles/hover.css";
import "@/styles/page-motion.css";

// Session + live data are request-scoped; never prerender the shell.
export const dynamic = "force-dynamic";

// The authenticated portal shell: top bar (bottom bar on phones), app rail, main and ⌘K palette.
// The signed-in user (real OIDC session, or a dev-mode admin mock) drives RBAC;
// DataProvider seeds the live snapshot and keeps it fresh by polling.
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  // Don't block first paint on a cold upstream: getSnapshotFast serves the last good
  // snapshot if a fresh one would be slow, and refreshes in the background.
  const [user, { snapshot, stale }] = await Promise.all([getSessionUser(), getSnapshotFast()]);
  const sees = await getServiceAccess(user);
  const seed = scrubForMember(snapshot, user, sees);
  // These prefs are per-user; the dashboards seed drives desktop Home *and* the mobile
  // dashboard from one source (the mobile shell never renders the page that fetched it).
  const [pinned, dismissed, dashboards] = await Promise.all([
    getFavorites(user.id),
    dismissalsFor(user, snapshot.services, sees),
    // Only admins have the dashboard; nobody else is sent a saved layout.
    user.id !== "anon" && user.role === "admin" ? getDashboards(user.id) : Promise.resolve(null),
  ]);
  // A pin on a service the person can no longer see is left out (and kept in the DB).
  const hiddenIds = new Set(snapshot.services.filter((s) => !sees(s)).map((s) => s.id));
  const favorites = pinned.filter((id) => !hiddenIds.has(id));
  // An admin's "preview as member" shows what a friend would see.
  const previewLevels = user.role === "admin" ? await getSectionLevels({ role: "user", groups: ["friends"] }) : undefined;
  // Seed the mobile/desktop shell from the request UA so the first paint is
  // device-correct (matchMedia refines it after mount). See lib/viewport.ts.
  const initialIsMobile = isMobileUserAgent((await headers()).get("user-agent"));
  return (
    <MessageProvider>
      <PortalProvider user={user} previewLevels={previewLevels} oidc={authConfigured} favorites={favorites} initialDashboards={dashboards} dismissed={dismissed}>
        <DataProvider initial={seed} initialStale={stale}>
          <MobileProvider initialIsMobile={initialIsMobile}>
            <MobileShell>{children}</MobileShell>
          </MobileProvider>
        </DataProvider>
      </PortalProvider>
    </MessageProvider>
  );
}
