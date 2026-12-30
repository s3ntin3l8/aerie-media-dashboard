// The words and icon of each state of a replacement, and of where the old file is: the same
// wherever one is shown.
import type { ReplacementView } from "@/lib/media/replacementTypes";

export const STATE: Record<ReplacementView["state"], { text: string; icon: string }> = {
  downloading: { text: "Downloading the new file", icon: "download" },
  importing: { text: "Importing the new file", icon: "sync" },
  done: { text: "Replaced", icon: "check_circle" },
  failed: { text: "Not replaced", icon: "cancel" },
  attention: { text: "Needs a look", icon: "warning" },
};

/** The same states where the old version is on its way back. */
const BACK: Partial<Record<ReplacementView["state"], string>> = {
  importing: "Bringing back the old version",
  done: "Old version brought back",
  failed: "Not brought back",
};

export const stateText = (item: Pick<ReplacementView, "source" | "state">) => (item.source === "restore" && BACK[item.state]) || STATE[item.state].text;

export const OLD_FILE = {
  bin: "The old file is in the recycle bin.",
  gone: "The old file is gone.",
  unknown: "It couldn’t be checked whether the old file is in a recycle bin.",
};
