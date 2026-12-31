// Reading the files of a stuck download (client-safe).
import type { DownloadItem } from "@/lib/media/downloadTypes";
import type { ImportCandidate, ImportCandidates } from "@/lib/media/importTypes";

export function filesUrl(item: DownloadItem): string {
  const by = item.downloadId ? `downloadId=${encodeURIComponent(item.downloadId)}` : `queueId=${item.queueIds[0]}`;
  return `/api/downloads/import?service=${item.serviceId}&${by}`;
}

/** The files, or in words why there are none to show. */
export async function readImportFiles(url: string, signal: AbortSignal): Promise<{ files: ImportCandidate[] } | { error: string }> {
  try {
    const res = await fetch(url, { cache: "no-store", signal });
    const body = (await res.json()) as ImportCandidates & { message?: string };
    if (res.ok) return { files: body.files };
    return { error: res.status === 404 ? "It isn’t waiting to be imported any more." : `The files couldn’t be read. ${body.message ?? "Please try again."}` };
  } catch {
    return { error: "The files couldn’t be read. Please try again." };
  }
}
