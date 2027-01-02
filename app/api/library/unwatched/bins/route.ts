import "server-only";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { recycleBin } from "@/lib/media/recycleBin";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** Whether Radarr and Sonarr have a recycle bin, read now, for the removal's dialog. */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "library", "write")) return reply({ error: "forbidden" }, 403);
  const [movie, series] = await Promise.all([recycleBin("radarr"), recycleBin("sonarr")]);
  return reply({ movie, series });
}
