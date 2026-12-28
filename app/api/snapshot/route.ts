import { NextResponse } from "next/server";
import { getSnapshot } from "@/lib/data/snapshot";
import { scrubForMember } from "@/lib/data/scrub";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // Levels and visibility are read on every poll, so a change applies on the next.
  const [user, snapshot] = await Promise.all([getSessionUser(), getSnapshot()]);
  const data = scrubForMember(snapshot, user, await getServiceAccess(user));
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
