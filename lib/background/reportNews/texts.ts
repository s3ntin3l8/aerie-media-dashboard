// ============================================================
// AERIE — what a message about a problem report says (server-only)
// Plain words and what people wrote: no service, host or error.
// ============================================================
import "server-only";
import type { Text } from "@/lib/background/requestNews/texts";
import { episodeText, problemOfIssueType } from "@/lib/issues/types";

export function reportedText(name: string | undefined, title: string, report: { type: number; season: number; episode: number }, note: string): Text {
  const what = [problemOfIssueType(report.type).label, episodeText(report)].filter(Boolean).join(" · ");
  return { title: `${name || "Someone"} reported a problem with ${title}`, body: [what, note].filter(Boolean).join(". ") };
}

/** One message for what happened to someone's own report since the last look. */
export function answeredText(title: string, answer: string | undefined, closed: boolean): Text {
  return {
    title: closed ? `Your report about ${title} was closed` : `An answer about ${title}`,
    body: answer || "Tap to see your reports.",
  };
}
