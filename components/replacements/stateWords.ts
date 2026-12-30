// The words and icon of each state of a replacement, the same wherever one is shown.
import type { ReplacementView } from "@/lib/media/replacementTypes";

export const STATE: Record<ReplacementView["state"], { text: string; icon: string }> = {
  downloading: { text: "Downloading the new file", icon: "download" },
  importing: { text: "Importing the new file", icon: "sync" },
  done: { text: "Replaced", icon: "check_circle" },
  failed: { text: "Not replaced", icon: "cancel" },
  attention: { text: "Needs a look", icon: "warning" },
};
