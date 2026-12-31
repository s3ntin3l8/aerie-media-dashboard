// ============================================================
// AERIE — removing a title: what goes over the wire (client-safe)
// ============================================================
import type { TitleKind } from "@/lib/media/titleTypes";

export interface RemoveRequest {
  kind: TitleKind;
  /** TMDB id of a movie, TVDB id of a series. */
  externalId: number;
  /** Counts only when exactly `true`. */
  deleteFiles: boolean;
  /** Stop import lists from adding it again. Counts only when exactly `true`. */
  exclude: boolean;
  /** The protection that was shown and confirmed (RemoveInfo.kept.token). */
  confirmKept?: string;
}

/** What the dialog shows before anything is removed. */
export interface RemoveInfo {
  /** Missing when it may not be shown. */
  folder?: string;
  sizeBytes: number;
  /** null: it could not be read. */
  recycleBin: boolean | null;
  /** null: the queue could not be read. */
  downloading: boolean | null;
  /** Someone asked to keep it: removing it needs one more confirmation. */
  kept?: { name: string; until: string; token: string };
}

export type RemoveResult =
  | {
      ok: true;
      /** Something about the removal that is worth knowing; the title is gone all the same. */
      warning?: string;
    }
  | { ok: false; message: string };
