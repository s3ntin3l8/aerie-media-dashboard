import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { atLeast } from "@/lib/auth/sections";
import { listAnnouncements } from "@/lib/data/announcements";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "private, no-store" };

/** Announcements for everyone signed in; `system` write also gets the ones still to come. */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const user = await viewerFor(req, await getSessionUser());
  const items = await listAnnouncements(user.id, atLeast(user.levels, "system", "write"));
  return NextResponse.json(items, { headers: noStore });
}
