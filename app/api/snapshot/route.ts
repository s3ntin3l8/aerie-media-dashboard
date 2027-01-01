import { NextResponse } from "next/server";
import { getSnapshot } from "@/lib/data/snapshot";
import { scrubForMember } from "@/lib/data/scrub";
import { dismissalsFor } from "@/lib/data/dismissals";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // Levels and visibility are read on every poll, so a change applies on the next.
  const [user, snapshot] = await Promise.all([getSessionUser(), getSnapshot()]);
  const sees = await getServiceAccess(user);
  const data = scrubForMember(snapshot, user, sees);
  // The browser's navigation follows these, so it changes together with the data.
  const viewer = { role: user.role, levels: user.levels, dismissed: await dismissalsFor(user, snapshot.services, sees) };
  return NextResponse.json({ ...data, viewer }, { headers: { "Cache-Control": "no-store" } });
}
