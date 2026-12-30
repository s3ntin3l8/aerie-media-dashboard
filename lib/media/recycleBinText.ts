// ============================================================
// AERIE — what a recycle bin means for a file, in words (client-safe)
// ============================================================

export const RECYCLE_BIN_TEXT = {
  kept: "The files go to the recycle bin.",
  none: "There is no recycle bin, so this can’t be undone.",
  unknown: "It couldn’t be checked whether there is a recycle bin, so deleting may not be undoable.",
};

/** null: the setting couldn't be read. */
export const recycleBinText = (bin: boolean | null) => (bin === null ? RECYCLE_BIN_TEXT.unknown : bin ? RECYCLE_BIN_TEXT.kept : RECYCLE_BIN_TEXT.none);
