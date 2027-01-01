// The series a person follows — one view for desktop and phone.
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { Following, type FollowedItem } from "@/components/views/Following";
import { guardPage } from "@/lib/auth/pageGuard";
import { librarySeries } from "@/lib/follows/library";
import { followsOf } from "@/lib/follows/store";
import { logText } from "@/lib/logText";
import "@/styles/follows.css";

export const metadata: Metadata = { title: "Series you follow" };

export default async function FollowingPage() {
  const user = await guardPage("library", "read");
  const follows = await followsOf(user.id).catch((e) => {
    console.warn(`[follows] not read: ${logText(e)}`);
    return null;
  });
  // Without names the list still stands, so a series can be let go.
  const series = follows?.length
    ? await librarySeries().catch((e) => {
        console.warn(`[follows] names not read: ${logText(e)}`);
        return null;
      })
    : [];
  const named = new Map((series ?? []).map((s) => [s.tvdbId, s]));
  const items: FollowedItem[] | null =
    follows &&
    follows
      .map(({ tvdbId }) => ({ tvdbId, title: named.get(tvdbId)?.title, year: named.get(tvdbId)?.year }))
      .sort((a, b) => (a.title ?? "").localeCompare(b.title ?? "") || a.tvdbId - b.tvdbId);
  return <Following items={items} />;
}
