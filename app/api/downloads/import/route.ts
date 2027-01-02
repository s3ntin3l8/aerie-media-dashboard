import "server-only";
import { NextRequest } from "next/server";
import { safeErrorText } from "@/lib/admin/operations";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { hiddenServices } from "@/lib/data/redact";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { importableDownload, listImportCandidates } from "@/lib/media/manualImport";
import type { ImportCandidates } from "@/lib/media/importTypes";
import { arrService, importer, reply, unavailable } from "./guard";

export const dynamic = "force-dynamic";

/** A rejection can quote where the file lies; from the first absolute path to its last slash goes. */
const withoutFolders = (text: string) => text.replace(/(^|[\s"'(:=])(?:\/|[a-z]:\\)[^"\n]*[\\/]/gi, "$1…/");

/**
 * The files of a stuck download, for people with `downloads` write. It is named by its download id,
 * or (people who aren't admins have none) by one of its queue records.
 */
export async function GET(req: NextRequest) {
  const who = await importer(req);
  if ("refused" in who) return who.refused;
  const { user } = who;

  const params = req.nextUrl.searchParams;
  const service = arrService(params.get("service"));
  const downloadId = params.get("downloadId") ?? "";
  const queueId = params.get("queueId") ?? "";
  if (!service || !(downloadId || /^[1-9]\d{0,9}$/.test(queueId))) return reply({ error: "bad request" }, 400);

  try {
    const download = await importableDownload(service, { downloadId, queueId: Number(queueId) });
    if (!download) return reply({ error: "not found" }, 404);
    let files = await listImportCandidates(service, download.downloadId);
    const hidden = user.role === "admin" ? null : hiddenServices(await getServiceConfigs(), await getServiceAccess(user));
    files = files.map((f) => ({
      ...f,
      warnings: f.warnings.map((w) => {
        if (!hidden) return safeErrorText(w);
        return hidden.mentions(w) ? "Needs a look by an admin" : withoutFolders(safeErrorText(w));
      }),
    }));
    const body: ImportCandidates = { files };
    return reply(body);
  } catch (e) {
    return unavailable(user, e);
  }
}
