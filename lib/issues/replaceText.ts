// ============================================================
// AERIE — what is said about the old release (server-only)
// `library` is "Radarr" or "Sonarr", or plain words for someone
// who may not see that service.
// ============================================================
import "server-only";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { hiddenServices } from "@/lib/data/redact";
import { getServiceConfigs } from "@/lib/integrations/registry";
import type { ArrId } from "@/lib/media/monitoring";
import type { BlockOutcome } from "@/lib/issues/replaceLink";
import type { AppUser } from "@/lib/types";

export async function libraryNames(user: AppUser): Promise<Record<ArrId, string>> {
  const hidden = hiddenServices(await getServiceConfigs(), await getServiceAccess(user));
  const name = (id: ArrId, known: string) => (hidden.has(id) ? "the library" : known);
  return { radarr: name("radarr", "Radarr"), sonarr: name("sonarr", "Sonarr") };
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function blockNotes(block: BlockOutcome, mayAlsoSearch: boolean, library: string): string[] {
  const said: Record<BlockOutcome, string> = {
    blocked: "The old release is blocked, so it isn’t chosen again.",
    already: "The old release was already blocked.",
    "not-found": "The old release couldn’t be found in the history, so nothing was blocked.",
    unread: "The history couldn’t be read, so nothing was blocked.",
    pack: `The old file came in a pack with other episodes, so nothing was blocked: that would block the whole pack, and ${library} might search for every episode of it.`,
    several: "The files of this season came from several releases, so nothing was blocked.",
    "no-file": "There was no file here, so there was nothing to block.",
    same: "The new release looks like the one that is here, so nothing was blocked.",
    failed: "The old release couldn’t be blocked.",
  };
  return [said[block], ...(mayAlsoSearch ? [`${capital(library)} may also look for a release itself.`] : [])];
}
