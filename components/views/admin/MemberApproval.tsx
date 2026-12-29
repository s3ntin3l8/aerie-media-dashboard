"use client";
// ============================================================
// AERIE — Admin · Members: does a person's request need an OK?
// ============================================================
import React, { useCallback, useEffect, useState } from "react";
import { getApprovalChoices, setAutoApprove } from "@/app/(portal)/admin/actions";
import type { AlwaysReason, ApprovalKind, ApprovalState } from "@/lib/admin/autoApprove";
import { Icon } from "@/components/primitives";
import "@/styles/permissions.css";

export const APPROVAL_KINDS: { kind: ApprovalKind; label: string }[] = [
  { kind: "movies", label: "Movies" },
  { kind: "series", label: "Series" },
];

const ALWAYS_TEXT: Record<AlwaysReason, string> = {
  owner: "Always approved: they own Overseerr.",
  admin: "Always approved: they are an administrator in Overseerr.",
  manager: "Always approved: they manage requests in Overseerr.",
};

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
    setSaving(userId);
    setSaveError(null);
    try {
      const saved = await setAutoApprove({ userId, kind, on });
      if (saved.ok) setPeople((p) => p && { ...p, [userId]: saved.state });
      else {
        setSaveError({ userId, text: saved.error });
        // What Overseerr holds now is unknown after a failure, so read it again.
        await load();
      }
    } catch {
      setSaveError({ userId, text: "The change couldn't be saved. Try again." });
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

/** What to show instead of the two choices, or `null` when the person has them. */
export function approvalNote(approvals: Approvals, userId: string): React.ReactNode {
  if (!approvals.people) return <span className="perm-muted">{approvals.loadError ? "Not available right now." : "Loading…"}</span>;
  const state = approvals.people[userId];
  // Someone who appeared after the choices were read.
  if (!state) return <span className="perm-muted">Reload to see their choices.</span>;
  if (state.status === "choice") return null;
  if (state.status === "always") return <span className="perm-muted">{ALWAYS_TEXT[state.reason]}</span>;
  if (state.status === "unlinked")
    return (
      <span className="member-unlinked">
        <Icon name="link_off" size={15} />
        <span>
          <strong>No Overseerr account linked</strong>
          <span className="perm-muted">There is nothing to choose until they have one.</span>
        </span>
      </span>
    );
  return <span className="perm-muted">Their Overseerr account couldn&apos;t be read. Reload to try again.</span>;
}

export function ApprovalChoice({ approvals, userId, person, kind, label }: { approvals: Approvals; userId: string; person: string; kind: ApprovalKind; label: string }) {
  const state = approvals.people?.[userId];
  if (state?.status !== "choice") return null;
  const name = `approval:${userId}:${kind}`;
  return (
    <div role="radiogroup" aria-label={`${label} for ${person}`} aria-busy={approvals.saving === userId} className="perm-seg member-seg">
      {[
        { on: false, text: "Needs an OK", tone: "read" },
        { on: true, text: "Approved automatically", tone: "write" },
      ].map((option) => (
        <label key={option.text} className={`perm-opt perm-opt--${option.tone}`}>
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
