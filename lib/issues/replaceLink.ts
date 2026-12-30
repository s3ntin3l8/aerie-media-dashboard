// ============================================================
// AERIE — which download a report is waiting for (server-only)
// Kept with the reports' other marks. Removed when the report is
// closed or gone, and only the newest ones are kept.
// ============================================================
import "server-only";
import type { ArrId } from "@/lib/media/monitoring";
import { marks } from "@/lib/issues/marks";
import type { ReplacementState } from "@/lib/issues/types";

export const MAX_LINKS = 100;
const PREFIX = "x:";
export const linkKey = (issueId: number) => `${PREFIX}${issueId}`;

/** What happened to the release of the file that was there. */
export type BlockOutcome =
  | "blocked"
  | "already"
  | "not-found"
  | "unread"
  | "pack"
  | "several"
  | "no-file"
  | "same"
  | "failed";

export interface ReplaceLink {
  at: number;
  service: ArrId;
  recordId: number;
  /** Sonarr's ids of the reported episodes; empty for a movie. */
  episodeIds: number[];
  /** The chosen release's name, to find its grab while the download id is unknown. */
  title: string;
  downloadId?: string;
  /** The newest history record before the grab; missing when the history couldn't be read. */
  after?: number;
  block: BlockOutcome;
  /** Radarr or Sonarr may search for a release itself. */
  mayAlsoSearch: boolean;
  /** As last worked out from both the queue and the history. */
  state?: ReplacementState;
}

export const readLinks = async (): Promise<Map<number, ReplaceLink>> =>
  new Map([...(await marks().entries<ReplaceLink>(PREFIX))].map(([key, link]) => [Number(key.slice(PREFIX.length)), link]));

export const readLink = (issueId: number) => marks().get<ReplaceLink>(linkKey(issueId));

export async function dropLink(issueId: number): Promise<void> {
  await marks().delete(linkKey(issueId));
}

export async function saveLink(issueId: number, link: ReplaceLink): Promise<void> {
  await marks().set(linkKey(issueId), link);
  const all = [...(await readLinks())].sort(([, a], [, b]) => b.at - a.at);
  for (const [id] of all.slice(MAX_LINKS)) await dropLink(id);
}

/** Add what was found out later, unless the link has been replaced or removed meanwhile. */
export async function patchLink(issueId: number, at: number, patch: Partial<Pick<ReplaceLink, "downloadId" | "state">>): Promise<void> {
  const link = await readLink(issueId);
  if (link?.at === at) await marks().set(linkKey(issueId), { ...link, ...patch });
}
