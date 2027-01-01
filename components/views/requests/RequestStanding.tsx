import React from "react";
import { Icon } from "@/components/primitives";
import { requestStateText, type MyRequest, type RequestState } from "@/lib/media/requestStatusTypes";

const LOOK: Record<RequestState, { icon: string; tone: "ready" | "way" | "waiting" | "plain" }> = {
  ready: { icon: "check", tone: "ready" },
  partial: { icon: "check", tone: "ready" },
  downloading: { icon: "download", tone: "way" },
  release: { icon: "schedule", tone: "way" },
  approved: { icon: "schedule", tone: "way" },
  looking: { icon: "search", tone: "way" },
  hard: { icon: "search", tone: "waiting" },
  stuck: { icon: "hourglass_top", tone: "waiting" },
  waiting: { icon: "schedule", tone: "plain" },
  declined: { icon: "info", tone: "waiting" },
};

/** The state in words, with its progress bar while it downloads. */
export function RequestStanding({ request }: { request: MyRequest }) {
  const { icon, tone } = LOOK[request.state];
  const text = requestStateText(request);
  return (
    <>
      <div className={`disc-state disc-state--${tone}`}>
        <Icon name={icon} size={16} />
        {text}
      </div>
      {request.state === "downloading" && request.pct != null && (
        <div className="disc-progress" role="progressbar" aria-label={`${request.title}: ${text}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={request.pct}>
          <span style={{ transform: `translateX(${request.pct - 100}%)` }} />
        </div>
      )}
    </>
  );
}
