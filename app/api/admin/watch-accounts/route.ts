import "server-only";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getWatchAccounts } from "@/lib/admin/watchAccounts";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** The accounts on the media servers and who has which, for admins. */
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (user.role !== "admin") return reply({ error: "forbidden" }, 403);
  return reply(await getWatchAccounts());
}
