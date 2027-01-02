import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { safeErrorText } from "@/lib/admin/operations";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { hiddenServices } from "@/lib/data/redact";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { logText } from "@/lib/logText";
import { NotThere } from "@/lib/media/monitoring";
import { removeFacts } from "@/lib/media/removeTitle";
import type { RemoveInfo } from "@/lib/media/removeTypes";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Folder, size, recycle bin and queue of a title about to be removed, for people with `library` write. */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "library", "write")) return reply({ error: "forbidden" }, 403);
  const kind = req.nextUrl.searchParams.get("kind");
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if ((kind !== "movie" && kind !== "series") || !/^[1-9]\d{0,9}$/.test(id)) return reply({ error: "bad request" }, 400);

  try {
    const { folder, ...facts } = await removeFacts(kind, Number(id));
    const hidden = hiddenServices(await getServiceConfigs(), await getServiceAccess(user));
    const body: RemoveInfo = { ...facts, ...(folder && !hidden.mentions(folder) ? { folder } : {}) };
    return reply(body);
  } catch (e) {
    if (e instanceof NotThere) return reply({ error: "gone" }, 404);
    console.warn(`[library] remove info: ${logText(safeErrorText(e))}`);
    return reply({ error: "unavailable" }, 502);
  }
}
