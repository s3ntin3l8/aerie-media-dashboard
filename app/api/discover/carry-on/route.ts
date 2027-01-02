import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { atLeast } from "@/lib/auth/sections";
import { viewerFor } from "@/lib/auth/previewViewer";
import { carryOn } from "@/lib/media/carryOn";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** What the person stopped halfway, for `library` read. Who is asking comes from the session only. */
export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(request, await getSessionUser());
  if (!atLeast(user.levels, "library", "read")) return reply({ error: "forbidden" }, 403);
  try {
    return reply(await carryOn(user));
  } catch {
    return reply([]);
  }
}
