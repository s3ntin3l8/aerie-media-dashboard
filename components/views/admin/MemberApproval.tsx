"use client";
// ============================================================
// AERIE — Admin · People: does a person's request need an OK?
// ============================================================
import React, { useCallback, useEffect, useState } from "react";
import { getApprovalChoices, setAutoApprove } from "@/app/(portal)/admin/actions";
import type { ApprovalChoices, ApprovalKind, ApprovalState } from "@/lib/admin/autoApprove";
import { Icon } from "@/components/primitives";
import "@/styles/permissions.css";
import { Loading, Skeleton } from "@/components/Skeleton";

export const APPROVAL_KINDS: { kind: ApprovalKind; label: string }[] = [
  { kind: "movies", label: "Movies" },
  { kind: "series", label: "Series" },
];

export interface Approvals {
  /** `null` while loading, and after a failed read. */
  people: Record<string, ApprovalState> | null;
  loadError: string | null;
  saveError: { userId: string; text: string } | null;
  /** The person whose choice is being written. */
  saving: string | null;
  reload: () => void;
  choose: (userId: string, kind: ApprovalKind, on: boolean) => void;
}

export function useApprovals(): Approvals {
  const [people, setPeople] = useState<Approvals["people"]>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<Approvals["saveError"]>(null);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const read = await getApprovalChoices();
      setPeople(read.ok ? read.people : null);
      setLoadError(read.ok ? null : read.error);
    } catch {
      setPeople(null);
      setLoadError("The choices couldn't be read. Try again.");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const choose = async (userId: string, kind: ApprovalKind, on: boolean) => {
    const before = people?.[userId];
    if (before?.status !== "choice") return;
    const show = (state: ApprovalState) => setPeople((p) => p && { ...p, [userId]: state });
    setSaving(userId);
    setSaveError(null);
    show({ ...before, [kind]: on } satisfies ApprovalState & ApprovalChoices);
    try {
      const saved = await setAutoApprove({ userId, kind, on });
      if (saved.ok) show(saved.state);
      else {
        show(before);
        setSaveError({ userId, text: saved.error });
        // What Overseerr holds now is unknown after a failure, so read it again; without an answer the old value stays.
        const read = await getApprovalChoices();
        if (read.ok) setPeople(read.people);
      }
    } catch {
      show(before);
      setSaveError((e) => e ?? { userId, text: "The change couldn't be saved. Try again." });
    }
    setSaving(null);
  };

  return {
    people,
    loadError,
    saveError,
    saving,
    reload: () => void load(),
    choose: (userId, kind, on) => void choose(userId, kind, on),
  };
}

const NO_ACCOUNT = "No Overseerr account";

/** What to show instead of the two choices, or `null` when the person has them. */
export function approvalNote(approvals: Approvals, userId: string): React.ReactNode {
  if (!approvals.people) {
    if (approvals.loadError) return <span className="perm-muted">Not available right now.</span>;
    // One of many: `ApprovalsLoading` says it once.
    return <Loading><Skeleton w={160} h={36} radius={12} /></Loading>;
  }
  const state = approvals.people[userId];
  // Someone who appeared after the choices were read.
  if (!state) return <span className="perm-muted">Reload to see their choices.</span>;
  if (state.status === "choice") return null;
  if (state.status === "always") return <span className="perm-muted">Always approved</span>;
  if (state.status === "unlinked")
    return (
      <span className="member-unlinked">
        <Icon name="warning" size={16} />
        <span>
          <strong>{NO_ACCOUNT}</strong>
          <span className="perm-muted">Can look, but not ask for anything</span>
        </span>
      </span>
    );
  return <span className="perm-muted">Their Overseerr account couldn&apos;t be read. Reload to try again.</span>;
}

/** Says once that the choices are on their way. */
export function ApprovalsLoading({ approvals }: { approvals: Approvals }) {
  return !approvals.people && !approvals.loadError ? <Loading label="Loading the approval choices…" /> : null;
}

/** The same in one line, for the phone's list. */
export function approvalSummary(approvals: Approvals, userId: string): React.ReactNode {
  if (!approvals.people) return approvals.loadError ? "Not available right now." : <Loading><Skeleton w={180} h={12} radius={6} /></Loading>;
  const state = approvals.people[userId];
  if (!state) return "Reload to see their choices.";
  if (state.status === "always") return "Always approved";
  if (state.status === "unlinked") return NO_ACCOUNT;
  if (state.status === "unreadable") return "Their account couldn't be read";
  if (state.movies && state.series) return "Movies and series automatic";
  if (state.movies) return "Movies automatic, series need an OK";
  if (state.series) return "Series automatic, movies need an OK";
  return "Everything needs an OK";
}

export function ApprovalChoice({ approvals, userId, person, kind, label }: { approvals: Approvals; userId: string; person: string; kind: ApprovalKind; label: string }) {
  const state = approvals.people?.[userId];
  if (state?.status !== "choice") return null;
  const name = `approval:${userId}:${kind}`;
  return (
    <div role="radiogroup" aria-label={`${label} for ${person}`} aria-busy={approvals.saving === userId} className="perm-seg member-seg">
      {[
        { on: false, text: "Needs an OK", className: "perm-opt" },
        { on: true, text: "Automatic", className: "perm-opt perm-opt--write" },
      ].map((option) => (
        <label key={option.text} className={option.className}>
          <input data-changes
            type="radio"
            name={name}
            checked={state[kind] === option.on}
            disabled={approvals.saving !== null}
            onChange={() => approvals.choose(userId, kind, option.on)}
          />
          <span>{option.text}</span>
        </label>
      ))}
    </div>
  );
}

export function ApprovalSaveError({ approvals, userId }: { approvals: Approvals; userId: string }) {
  if (approvals.saveError?.userId !== userId) return null;
  return (
    <p role="alert" className="perm-error member-error">
      {approvals.saveError.text}
    </p>
  );
}
