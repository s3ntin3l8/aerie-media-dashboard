import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getSnapshot } from "@/lib/data/snapshot";
import { scrubForMember } from "@/lib/data/scrub";
import { dismissalsFor } from "@/lib/data/dismissals";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * Names one finished answer for one person. Their id is part of it, so a tag never fits someone else,
 * even where both would be sent the same. Anything that changes the answer changes the tag.
 */
function tagOf(userId: string, body: string): string {
  return `"${createHash("sha256").update(JSON.stringify(userId)).update(body).digest("base64url")}"`;
}

/** A proxy that compresses may have marked the tag as weak. `*` names no answer, so it gets one in full. */
const holds = (sent: string | null, tag: string) => (sent ?? "").split(",").some((t) => t.trim().replace(/^W\//, "") === tag);

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // Levels and visibility are read on every poll, so a change applies on the next.
  const [user, snapshot] = await Promise.all([getSessionUser(), getSnapshot()]);
  const sees = await getServiceAccess(user);
  const data = scrubForMember(snapshot, user, sees);
  // The browser's navigation follows these, so it changes together with the data.
  const viewer = { role: user.role, levels: user.levels, dismissed: await dismissalsFor(user, snapshot.services, sees) };
  const body = JSON.stringify({ ...data, viewer });
  const headers = { "Cache-Control": "no-store", ETag: tagOf(user.id, body) };
  if (holds(request.headers.get("If-None-Match"), headers.ETag)) return new Response(null, { status: 304, headers });
  return new Response(body, { headers: { ...headers, "Content-Type": "application/json" } });
}
