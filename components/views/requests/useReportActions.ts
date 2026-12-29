"use client";
// Answering, closing and opening reports again. The server checks everything.
import { useCallback, useRef, useState } from "react";
import { useRefresh } from "@/components/portal/DataProvider";
import { useFlash } from "@/components/hooks/useFlash";
import { answerReport, closeReport, reopenReport } from "@/app/(portal)/requests/report-answer-actions";
import type { AnswerResult, InboxReport } from "@/lib/issues/types";

const UNSENT: AnswerResult = { ok: false, message: "That couldn’t be sent. Please try again." };

export function useReportActions(onChanged: () => void) {
  const refresh = useRefresh();
  const [busy, setBusy] = useState<number | null>(null);
  const [toast, flash] = useFlash();
  // State arrives a render late: this stops a second tap at once.
  const sending = useRef(false);

  const run = useCallback(
    async (id: number, send: () => Promise<AnswerResult>): Promise<AnswerResult | null> => {
      if (sending.current) return null;
      sending.current = true;
      setBusy(id);
      const result = await send().catch(() => UNSENT);
      sending.current = false;
      setBusy(null);
      flash(result.message);
      if (result.ok || result.changed) {
        onChanged();
        refresh();
      }
      return result;
    },
    [flash, onChanged, refresh],
  );

  return {
    busy,
    toast,
    answer: (r: InboxReport, message: string) => run(r.id, () => answerReport(r.id, message, r.state)),
    close: (r: InboxReport, message?: string) => run(r.id, () => closeReport(r.id, message)),
    reopen: (r: InboxReport) => run(r.id, () => reopenReport(r.id)),
  };
}

export type ReportActions = ReturnType<typeof useReportActions>;
