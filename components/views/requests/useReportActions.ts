"use client";
// Answering, closing and opening reports again. The server checks everything.
import { useCallback, useRef, useState } from "react";
import { useMessage } from "@/components/portal/MessageProvider";
import { useRefresh } from "@/components/portal/DataProvider";
import { answerReport, closeReport, reopenReport } from "@/app/(portal)/requests/report-answer-actions";
import type { AnswerResult, InboxReport } from "@/lib/issues/types";

const UNSENT: AnswerResult = { ok: false, message: "That couldn’t be sent. Please try again." };

type ReportDoing = "answer" | "close" | "reopen";

export function useReportActions(onChanged: () => void) {
  const refresh = useRefresh();
  const [busy, setBusy] = useState<number | null>(null);
  const [doing, setDoing] = useState<ReportDoing | null>(null);
  const { show } = useMessage();
  // State arrives a render late: this stops a second tap at once.
  const sending = useRef(false);

  const run = useCallback(
    async (id: number, what: ReportDoing, send: () => Promise<AnswerResult>): Promise<AnswerResult | null> => {
      if (sending.current) return null;
      sending.current = true;
      setBusy(id);
      setDoing(what);
      const result = await send().catch(() => UNSENT);
      sending.current = false;
      setBusy(null);
      setDoing(null);
      show({ text: result.message, tone: result.ok ? "ok" : "failed" });
      if (result.ok || result.changed) {
        onChanged();
        refresh();
      }
      return result;
    },
    [show, onChanged, refresh],
  );

  return {
    busy,
    doing,
    answer: (r: InboxReport, message: string) => run(r.id, "answer", () => answerReport(r.id, message, r.state)),
    close: (r: InboxReport, message?: string) => run(r.id, "close", () => closeReport(r.id, message)),
    reopen: (r: InboxReport) => run(r.id, "reopen", () => reopenReport(r.id)),
  };
}

export type ReportActions = ReturnType<typeof useReportActions>;
