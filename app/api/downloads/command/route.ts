import "server-only";
import { NextRequest } from "next/server";
import { safeErrorText } from "@/lib/admin/operations";
import { arrGet } from "@/lib/integrations/clients/arr";
import { arrQueueAll } from "@/lib/integrations/clients/arrQueueFull";
import { clearClientReads } from "@/lib/media/downloadClients";
import { clearDownloads, toItems } from "@/lib/media/downloads";
import { knownImport } from "@/lib/media/manualImport";
import { bustMonitoring } from "@/lib/media/monitoring";
import { FINAL_STATUSES, type CommandStatus } from "@/lib/media/monitorTypes";
import type { ImportStatus } from "@/lib/media/importTypes";
import { arrService, importer, reply, unavailable } from "../import/guard";

export const dynamic = "force-dynamic";

interface ArrCommand {
  name?: string;
  status?: string;
  message?: string;
}

const STATUSES: string[] = ["queued", "started", ...FINAL_STATUSES];

/** How an import Aerie started is going, for people with `downloads` write. */
export async function GET(req: NextRequest) {
  const who = await importer();
  if ("refused" in who) return who.refused;
  const { user } = who;

  const service = arrService(req.nextUrl.searchParams.get("service"));
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!service || !/^[1-9]\d{0,9}$/.test(id)) return reply({ error: "bad request" }, 400);
  const started = knownImport(service, Number(id));
  if (!started) return reply({ error: "not found" }, 404);

  let command: ArrCommand;
  try {
    command = await arrGet<ArrCommand>(service, `/api/v3/command/${Number(id)}`, 8_000);
  } catch (e) {
    return unavailable(user, e);
  }
  // Command numbers start again when the service restarts.
  if (command.name !== "ManualImport") return reply({ error: "not found" }, 404);
  const status = (STATUSES.includes(command.status ?? "") ? command.status : "started") as CommandStatus;
  const body: ImportStatus = {
    status,
    ...(user.role === "admin" && command.message ? { message: safeErrorText(command.message) } : {}),
  };
  if (FINAL_STATUSES.includes(status)) {
    for (const target of started.targets) bustMonitoring(target);
    clearDownloads();
    clearClientReads();
    if (status === "completed") {
      try {
        const records = (await arrQueueAll(service)).filter((r) => r.downloadId === started.downloadId);
        body.stuck = toItems(service, records)[0]?.state === "attention";
      } catch (e) {
        // Unknown then; the page's own read of the queue will tell.
        console.warn(`[downloads] import: ${safeErrorText(e)}`);
      }
    }
  }
  return reply(body);
}
