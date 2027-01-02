import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { atLeast } from "@/lib/auth/sections";
import { getNumbersSpace } from "@/lib/media/libraryNumbers";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/**
 * The space the library takes. Needs `library` read; each part has levels of its own
 * (getNumbersSpace): one's own requests `requests` read, the whole `library` write,
 * by person `library` write and `approvals` read.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "library", "read")) return reply({ error: "forbidden" }, 403);
  return reply(await getNumbersSpace(user));
}
