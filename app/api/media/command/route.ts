import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { safeErrorText } from "@/lib/admin/operations";
import { arrGet } from "@/lib/integrations/clients/arr";
import { logText } from "@/lib/logText";
import { bustMonitoring, knownSearch, queuedFor } from "@/lib/media/monitoring";
import { FINAL_STATUSES, type CommandStatus, type SearchStatus } from "@/lib/media/monitorTypes";
import { sourceFromAlias } from "@/lib/sourceAlias";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

interface ArrCommand {
  name?: string;
  status?: string;
  message?: string;
}

const STATUSES: string[] = ["queued", "started", ...FINAL_STATUSES];

/** How a search Aerie started is going, for people with `library` write. */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "library", "write")) return reply({ error: "forbidden" }, 403);

  const service = sourceFromAlias(req.nextUrl.searchParams.get("service") ?? "");
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if ((service !== "radarr" && service !== "sonarr") || !/^[1-9]\d{0,9}$/.test(id)) return reply({ error: "bad request" }, 400);
  const search = knownSearch(service, Number(id));
  if (!search) return reply({ error: "not found" }, 404);

  let command: ArrCommand;
  try {
    command = await arrGet<ArrCommand>(service, `/api/v3/command/${Number(id)}`, 8_000);
  } catch (e) {
    console.warn(`[library] command: ${logText(safeErrorText(e))}`);
    return reply({ error: "unavailable" }, 502);
  }
  // Command numbers start again when the service restarts.
  if (command.name !== search.name) return reply({ error: "not found" }, 404);
  const status = (STATUSES.includes(command.status ?? "") ? command.status : "started") as CommandStatus;
  const body: SearchStatus = {
    status,
    ...(user.role === "admin" && command.message ? { message: safeErrorText(command.message) } : {}),
  };
  if (FINAL_STATUSES.includes(status)) {
    bustMonitoring(search.target);
    if (status === "completed" && search.before) {
      const now = await queuedFor(search.target);
      if (now) body.started = [...now].some((key) => !search.before!.has(key));
    }
  }
  return reply(body);
}
