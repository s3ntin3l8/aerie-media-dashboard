"use client";
// ============================================================
// AERIE — Admin · People: a table on a desktop, a list and a sheet on a phone
// ============================================================
import React, { useCallback, useState } from "react";
import Link from "next/link";
import { useSnapshot } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { Icon, Avatar } from "@/components/primitives";
import { ModalShell } from "@/components/modals/ModalShell";
import { APPROVAL_KINDS, ApprovalChoice, ApprovalsLoading, ApprovalSaveError, approvalNote, approvalSummary, useApprovals, type Approvals } from "@/components/views/admin/MemberApproval";
import { LimitFields, LimitSaveError, limitLines, useLimits, type Limits } from "@/components/views/admin/MemberLimits";
import { useWatchAccounts, WatchesCell, WatchFields, WatchSaveError, type Watches } from "@/components/views/admin/MemberWatches";
import type { User } from "@/lib/types";
import "@/styles/request-dialog.css";
import "@/styles/members.css";

/** What of a person's settings the dialog shows. */
type Part = "all" | "limit" | "watches";

interface ListProps {
  users: User[];
  approvals: Approvals;
  limits: Limits;
  watches: Watches;
  /** The person whose dialog is open. */
  openId: string | null;
  open: (id: string, part: Part) => void;
  groupsOf: (u: User) => string;
}

const face = (u: User, size: number) => <Avatar name={u.name} src={u.avatar} size={size} color={u.role === "admin" ? "var(--primary)" : "var(--originator-court)"} />;

/** Overseerr holds no limit against an owner or administrator, so there is none to change. */
function exempt(approvals: Approvals, userId: string) {
  const state = approvals.people?.[userId];
  return state?.status === "always" && state.reason !== "manager";
}

function LimitCell({ u, approvals, limits, open }: { u: User } & Pick<ListProps, "approvals" | "limits" | "open">) {
  // Whatever is stored for them, Overseerr doesn't apply it.
  if (exempt(approvals, u.id)) return <span>No limit</span>;
  const current = limits.of(u);
  if (approvals.people?.[u.id]?.status === "unlinked" || (!current && !u.linked)) return <span className="perm-muted">–</span>;
  if (!current) return <span className="perm-muted">Not available</span>;
  const [first, second] = limitLines(current);
  return (
    <div className="member-limit">
      <span>
        {first}
        {second && <span className="perm-muted">{second}</span>}
      </span>
      <button type="button" className="btn btn-sm btn-secondary" aria-label={`Change the limit for ${u.name}`} onClick={() => open(u.id, "limit")}>
        Change
      </button>
    </div>
  );
}

function MemberTable({ users, approvals, limits, watches, openId, open, groupsOf }: ListProps) {
  return (
    <div className="aerie-x-scroll">
      <table className="perm-table member-table">
        <thead>
          <tr>
            <th scope="col">Person</th>
            {APPROVAL_KINDS.map(({ kind, label }) => (
              <th scope="col" key={kind}>{label}</th>
            ))}
            <th scope="col" className="member-limit-col">Limit</th>
            {watches.shown && <th scope="col" className="member-limit-col">Watches on</th>}
          </tr>
        </thead>
        <tbody>
          {users.map((u) => {
            const note = approvalNote(approvals, u.id);
            const state = approvals.people?.[u.id]?.status;
            return (
              <tr key={u.id}>
                <th scope="row">
                  <div className="member-who">
                    {face(u, 44)}
                    <span>
                      <strong>{u.name}</strong>
                      <span className="perm-muted">{groupsOf(u)}</span>
                    </span>
                  </div>
                </th>
                {!note ? (
                  APPROVAL_KINDS.map(({ kind, label }) => (
                    <td key={kind}>
                      <ApprovalChoice approvals={approvals} userId={u.id} person={u.name} kind={kind} label={label} />
                      {kind === "movies" && <ApprovalSaveError approvals={approvals} userId={u.id} />}
                    </td>
                  ))
                ) : state === "always" ? (
                  APPROVAL_KINDS.map(({ kind }) => <td key={kind}>{note}</td>)
                ) : state === "unlinked" ? (
                  <>
                    <td>{note}</td>
                    <td><span className="perm-muted">–</span></td>
                  </>
                ) : (
                  <td colSpan={APPROVAL_KINDS.length}>{note}</td>
                )}
                <td className="member-limit-col">
                  <LimitCell u={u} approvals={approvals} limits={limits} open={open} />
                  {openId !== u.id && <LimitSaveError limits={limits} userId={u.id} />}
                </td>
                {watches.shown && (
                  <td className="member-limit-col">
                    <WatchesCell u={u} watches={watches} open={() => open(u.id, "watches")} />
                    {openId !== u.id && <WatchSaveError watches={watches} userId={u.id} />}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function MemberList({ users, approvals, limits, watches, openId, open }: ListProps) {
  return (
    <ul className="member-list">
      {users.map((u) => (
        <li key={u.id}>
          <button type="button" aria-haspopup="dialog" onClick={() => open(u.id, "all")}>
            <span aria-hidden="true">{face(u, 40)}</span>
            <span className="member-list-text">
              <strong>{u.name}</strong>
              <span className="perm-muted">{approvalSummary(approvals, u.id)}</span>
            </span>
            <span aria-hidden="true">
              <Icon name="chevron_right" size={20} />
            </span>
          </button>
          {openId !== u.id && (
            <>
              <ApprovalSaveError approvals={approvals} userId={u.id} />
              <LimitSaveError limits={limits} userId={u.id} />
              <WatchSaveError watches={watches} userId={u.id} />
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

/** A person's settings: on a phone all of them, on a desktop the limit or the accounts (the choices are in the table). */
function PersonDialog({ u, part, approvals, limits, watches, groups, onClose }: { u: User; part: Part; approvals: Approvals; limits: Limits; watches: Watches; groups: string; onClose: () => void }) {
  const note = approvalNote(approvals, u.id);
  const unlinked = approvals.people?.[u.id]?.status === "unlinked" || (!limits.of(u) && !u.linked);
  return (
    <ModalShell open sheet onClose={onClose} width={460} title={u.name} sub={groups} lead={face(u, 40)}>
      <div className="member-dialog">
        {part === "all" &&
          (note ?? (
            <>
              {APPROVAL_KINDS.map(({ kind, label }) => (
                <div key={kind} className="member-choice">
                  <strong>{label}</strong>
                  <ApprovalChoice approvals={approvals} userId={u.id} person={u.name} kind={kind} label={label} />
                </div>
              ))}
              <ApprovalSaveError approvals={approvals} userId={u.id} />
            </>
          ))}
        {part !== "watches" && !unlinked && (exempt(approvals, u.id) ? <p className="perm-muted">No limit applies to them.</p> : <LimitFields u={u} limits={limits} />)}
        {part !== "limit" && <WatchFields u={u} watches={watches} />}
      </div>
    </ModalShell>
  );
}

export function AdminMembers({ isMobile }: { isMobile: boolean }) {
  const users = useSnapshot((s) => s.users);
  const groups = useSnapshot((s) => s.groups);
  const { user } = usePortal();
  const approvals = useApprovals();
  const limits = useLimits();
  const watches = useWatchAccounts();
  const [dialog, setDialog] = useState<{ id: string; part: Part } | null>(null);
  const openId = dialog?.id ?? null;
  const open = useCallback((id: string, part: Part) => setDialog({ id, part }), []);
  const close = useCallback(() => setDialog(null), []);

  // The people with something to choose come first, then those without an account, then admins.
  const rank = (u: User) => (u.role === "admin" ? 2 : u.linked ? 0 : 1);
  const ordered = [...users].sort((a, b) => rank(a) - rank(b));
  const groupsOf = (u: User) =>
    [...u.groups.map((name) => groups.find((g) => g.name === name)?.label ?? name), ...(u.id === user.id ? ["you"] : [])].join(", ");
  const opened = users.find((u) => u.id === openId);
  const List = isMobile ? MemberList : MemberTable;

  return (
    <div className="member-page">
      {approvals.loadError && (
        <p role="alert" className="member-note">
          <span>{approvals.loadError}</span>
          <button type="button" className="btn btn-sm btn-secondary" onClick={approvals.reload}>
            Try again
          </button>
        </p>
      )}
      {watches.loadError && (
        <p role="alert" className="member-note">
          <span>The accounts people watch with couldn&apos;t be read.</span>
          <button type="button" className="btn btn-sm btn-secondary" onClick={watches.reload}>
            Try again
          </button>
        </p>
      )}
      <ApprovalsLoading approvals={approvals} />
      <List users={ordered} approvals={approvals} limits={limits} watches={watches} openId={openId} open={open} groupsOf={groupsOf} />
      <p className="member-note">
        <Icon name="info" size={15} />
        <span>
          Who needs an OK and the limits are saved in Overseerr, so they apply there too. People appear here after they first sign in. What they can open depends on their{" "}
          <Link href="/admin/permissions">group</Link>.
        </span>
      </p>
      {opened && <PersonDialog key={opened.id} u={opened} part={isMobile ? "all" : dialog!.part} approvals={approvals} limits={limits} watches={watches} groups={groupsOf(opened)} onClose={close} />}
    </div>
  );
}
