import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { tautulliStreamHistory, tautulliUsers } from "@/lib/integrations/clients";
import { getMembers } from "@/lib/integrations/registry";
import { ownHistory } from "@/lib/data/streamOwners";
import { atLeast } from "@/lib/auth/sections";
import { basicHistoryItem } from "@/lib/data/scrub";
import type { StreamHistoryItem } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  // Real auth gate: getSessionUser() never returns null (it falls back to a guest), so it can't
  // be used as the auth signal. Check the live session first, then resolve the normalized user.
  const session = await auth();
  if (!session?.user) return new NextResponse("Unauthorized", { status: 401 });
  const user = await viewerFor(req, await getSessionUser());

  // Everybody's history needs `streams` read; without it a person gets their own entries only.
  let history: StreamHistoryItem[];
  if (atLeast(user.levels, "streams", "read")) {
    history = await tautulliStreamHistory();
  } else {
    const [all, members, plexUsers] = await Promise.all([
      tautulliStreamHistory().catch(() => []),
      getMembers(),
      tautulliUsers().catch(() => null),
    ]);
    history = await ownHistory(all, user.id, members, plexUsers);
  }
  if (!atLeast(user.levels, "system", "write")) history = history.map(basicHistoryItem);
  // The upstream account id is for admins only (basicHistoryItem drops it too).
  if (user.role !== "admin") history = history.map(({ userId: _userId, ...h }) => h);

  return NextResponse.json({ history }, { headers: { "Cache-Control": "no-store" } });
}
