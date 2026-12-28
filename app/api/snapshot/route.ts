import { NextResponse } from "next/server";
import { getSnapshot } from "@/lib/data/snapshot";
import { scrubForMember } from "@/lib/data/scrub";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // The levels are read on every poll, so a changed one applies on the next.
  const [user, snapshot] = await Promise.all([getSessionUser(), getSnapshot()]);
  const data = scrubForMember(snapshot, user);
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
