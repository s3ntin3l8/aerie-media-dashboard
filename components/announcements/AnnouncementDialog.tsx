"use client";
// ============================================================
// AERIE — "Tell everyone": write or change an announcement
// A dialog on desktop, a bottom sheet on a phone. Times are entered
// in the person's own time zone and sent as UTC.
// ============================================================
import React, { useId, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { createAnnouncement, updateAnnouncement } from "@/app/(portal)/announcements/actions";
import { useDialogFocus } from "@/components/portal/AllApps";
import { Icon } from "@/components/primitives";
import {
  MAX_ANNOUNCEMENT,
  checkAnnouncement,
  formatWhen,
  textLength,
  type Announcement,
  type AnnouncementInput,
} from "@/lib/announcements";
import { BusyButton } from "@/components/BusyButton";

type Until = "2h" | "today" | "none" | "custom";
const UNTIL: { key: Until; label: string }[] = [
  { key: "2h", label: "2 hours" },
  { key: "today", label: "Today" },
  { key: "none", label: "Until removed" },
  { key: "custom", label: "Pick a time" },
];

/** What a datetime-local field holds: local time, to the minute. */
export function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** A field's local time as UTC; an empty or half-typed one stays invalid, so the check names it. */
const fromLocalInput = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
};

function endFor(until: Until, start: Date, custom: string): string | null {
  if (until === "none") return null;
  if (until === "custom") return fromLocalInput(custom);
  if (Number.isNaN(start.getTime())) return "";
  if (until === "2h") return new Date(start.getTime() + 2 * 3_600_000).toISOString();
  return new Date(start.getFullYear(), start.getMonth(), start.getDate(), 23, 59).toISOString();
}

export function AnnouncementDialog({ existing, phone, onClose, onSaved }: {
  existing?: Announcement;
  phone: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const id = useId();
  useDialogFocus(panelRef, onClose);

  const showing = existing?.current ?? false;
  const [text, setText] = useState(existing?.text ?? "");
  const [later, setLater] = useState(Boolean(existing && !showing));
  const [from, setFrom] = useState(() => toLocalInput(existing ? new Date(existing.startsAt) : new Date()));
  const [until, setUntil] = useState<Until>(!existing ? "2h" : existing.endsAt ? "custom" : "none");
  const [end, setEnd] = useState(() => toLocalInput(existing?.endsAt ? new Date(existing.endsAt) : new Date(Date.now() + 2 * 3_600_000)));
  const [maintenance, setMaintenance] = useState(existing?.maintenance ?? false);
  const [notify, setNotify] = useState(existing?.notify ?? false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const input = (): AnnouncementInput => ({
    text,
    startsAt: later ? fromLocalInput(from) : null,
    endsAt: endFor(until, later ? new Date(from) : new Date(), end),
    maintenance,
    notify,
  });
  const ends = endFor(until, later ? new Date(from) : new Date(), end);

  const save = () => {
    const value = input();
    const checked = checkAnnouncement(value, new Date());
    if ("error" in checked) return setError(checked.error);
    setError(undefined);
    start(async () => {
      try {
        const result = existing ? await updateAnnouncement(existing.id, value) : await createAnnouncement(value);
        if (!result.ok) return setError(result.message);
        onSaved();
        onClose();
      } catch {
        setError("That didn't work. Try again.");
      }
    });
  };

  return createPortal(
    <div className={phone ? "aerie-status-scrim" : "aerie-status-scrim aerie-system-scrim"} onClick={onClose}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        tabIndex={-1}
        className={phone ? "aerie-status-sheet ann-dialog" : "aerie-status-sheet aerie-system-dialog ann-dialog"}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="aerie-shell-btn aerie-status-close" aria-label="Close" onClick={onClose}>
          <span aria-hidden="true"><Icon name="close" size={20} /></span>
        </button>
        <h2 id={`${id}-title`} className="aerie-status-headline">{existing ? "Change announcement" : "Tell everyone"}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
          noValidate
        >
          <label className="ann-label" htmlFor={`${id}-text`}>Message</label>
          <textarea id={`${id}-text`} className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
          <p className="ann-count" data-over={textLength(text.trim()) > MAX_ANNOUNCEMENT || undefined}>
            {textLength(text.trim())} of {MAX_ANNOUNCEMENT}
          </p>

          <fieldset>
            <legend className="ann-label">Show from</legend>
            <div className="ann-choices">
              <button type="button" aria-pressed={!later} onClick={() => setLater(false)}>{showing ? "As before" : "Now"}</button>
              <button type="button" aria-pressed={later} onClick={() => setLater(true)}>Later</button>
            </div>
            {later && <input type="datetime-local" className="input" aria-label="Start" value={from} onChange={(e) => setFrom(e.target.value)} />}
          </fieldset>

          <fieldset>
            <legend className="ann-label">Until</legend>
            <div className="ann-choices">
              {UNTIL.filter((u) => !(maintenance && u.key === "none")).map((u) => (
                <button key={u.key} type="button" aria-pressed={until === u.key} onClick={() => setUntil(u.key)}>{u.label}</button>
              ))}
            </div>
            {until === "custom" && <input type="datetime-local" className="input" aria-label="End" value={end} onChange={(e) => setEnd(e.target.value)} />}
            <p className="ann-hint">{ends === null ? "Stays until you end it." : ends ? `Ends ${formatWhen(ends)}.` : "Choose when it ends."}</p>
          </fieldset>

          <label className="ann-check">
            <span>
              <strong>This is planned maintenance</strong>
              <span id={`${id}-maintenance`}>The status says “Planned break” instead of raising an alarm.</span>
            </span>
            <input
              type="checkbox"
              checked={maintenance}
              aria-describedby={`${id}-maintenance`}
              onChange={(e) => {
                setMaintenance(e.target.checked);
                if (e.target.checked && until === "none") setUntil("2h");
              }}
            />
          </label>

          <label className="ann-check">
            <span>
              <strong>Also notify</strong>
              <span id={`${id}-notify`}>Sent to people’s devices once, when it starts.</span>
            </span>
            <input type="checkbox" checked={notify} aria-describedby={`${id}-notify`} onChange={(e) => setNotify(e.target.checked)} />
          </label>

          {error && <p role="alert" className="ann-error">{error}</p>}
          <div className="aerie-system-confirm btn-foot ann-actions">
            <button type="button" className="btn btn-secondary" data-offline-ok onClick={onClose}>Cancel</button>
            <BusyButton type="submit" className="btn btn-primary" busy={pending} busyText="Saving">
              {existing ? "Save" : "Show message"}
            </BusyButton>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
