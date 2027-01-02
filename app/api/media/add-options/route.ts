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
import { addChoices } from "@/lib/media/addTitle";
import type { AddOptions } from "@/lib/media/addTypes";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Quality profiles and root folders for adding a title, for people with `library` write. */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "library", "write")) return reply({ error: "forbidden" }, 403);
  const kind = req.nextUrl.searchParams.get("kind");
  if (kind !== "movie" && kind !== "series") return reply({ error: "bad request" }, 400);

  try {
    const { folders, ...rest } = await addChoices(kind);
    const hidden = hiddenServices(await getServiceConfigs(), await getServiceAccess(user));
    const body: AddOptions = {
      ...rest,
      folders: folders.map((f, i) => ({
        id: f.id,
        label: hidden.mentions(f.path) ? `Folder ${i + 1}` : f.path,
        ...(f.freeSpace === undefined ? {} : { freeBytes: f.freeSpace }),
      })),
    };
    return reply(body);
  } catch (e) {
    console.warn(`[library] add options: ${logText(safeErrorText(e))}`);
    return reply({ error: "unavailable" }, 502);
  }
}
