import "server-only";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { getDownloads } from "@/lib/media/downloads";
import { downloadsForMember } from "@/lib/data/downloads";
import { downloadsSlowed } from "@/lib/background/slowdown";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** The complete Radarr/Sonarr queue, for people with `downloads` read. */
export async function GET() {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await getSessionUser();
  if (!atLeast(user.levels, "downloads", "read")) return reply({ error: "forbidden" }, 403);

  const [downloads, slowed] = await Promise.all([getDownloads(), downloadsSlowed()]);
  const shown = user.role === "admin" ? downloads : await downloadsForMember(downloads, user);
  return reply(slowed ? { ...shown, slowed } : shown);
}
