"use client";
// ============================================================
// AERIE — Admin · Members sub-view
// ============================================================
import React, { useEffect, useState, useTransition } from "react";
import type { OverseerrQuota } from "@/lib/types";
import { useData, useRefresh } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { setUserOverseerrQuota } from "@/app/(portal)/admin/actions";
import { Icon, Eyebrow, Pill, Chip, Avatar, Divider, ProgressBar } from "@/components/primitives";
import { APPROVAL_KINDS, ApprovalChoice, ApprovalSaveError, approvalNote, useApprovals, type Approvals } from "@/components/views/admin/MemberApproval";
import type { User } from "@/lib/types";
import "@/styles/members.css";

function QuotaEditor({ userId, linked, movieQuota, tvQuota, isMobile }: { userId: string; linked: boolean; movieQuota: OverseerrQuota | null; tvQuota: OverseerrQuota | null; isMobile: boolean }) {
  const refresh = useRefresh();
  const [pending, start] = useTransition();

  const [movieUnlim, setMovieUnlim] = useState(movieQuota?.limit == null);
  const [movieLimit, setMovieLimit] = useState(String(movieQuota?.limit ?? 10));
  const [movieDays, setMovieDays] = useState(String(movieQuota?.days ?? 7));
  const [tvUnlim, setTvUnlim] = useState(tvQuota?.limit == null);
  const [tvLimit, setTvLimit] = useState(String(tvQuota?.limit ?? 10));
  const [tvDays, setTvDays] = useState(String(tvQuota?.days ?? 7));

  useEffect(() => {
    setMovieUnlim(movieQuota?.limit == null);
    setMovieLimit(String(movieQuota?.limit ?? 10));
    setMovieDays(String(movieQuota?.days ?? 7));
    setTvUnlim(tvQuota?.limit == null);
    setTvLimit(String(tvQuota?.limit ?? 10));
    setTvDays(String(tvQuota?.days ?? 7));
  }, [movieQuota?.limit, movieQuota?.days, tvQuota?.limit, tvQuota?.days]);

  const save = (overrides: { mu?: boolean; tu?: boolean } = {}) => {
    const mu = overrides.mu !== undefined ? overrides.mu : movieUnlim;
    const tu = overrides.tu !== undefined ? overrides.tu : tvUnlim;
    start(async () => {
      await setUserOverseerrQuota(userId, {
        movieQuotaLimit: mu ? null : Math.max(1, Math.floor(Number(movieLimit) || 1)),
        movieQuotaDays: Math.max(1, Math.floor(Number(movieDays) || 7)),
        tvQuotaLimit: tu ? null : Math.max(1, Math.floor(Number(tvLimit) || 1)),
        tvQuotaDays: Math.max(1, Math.floor(Number(tvDays) || 7)),
      });
      refresh();
    });
  };

  const inpStyle: React.CSSProperties = {
    width: isMobile ? 48 : 36,
    padding: isMobile ? "6px 4px" : "2px 4px",
    height: isMobile ? 38 : "auto",
    borderRadius: 6,
    border: "1px solid var(--outline-variant)",
    background: "var(--surface-container)",
    color: "var(--on-surface)",
    fontFamily: "var(--font-mono)",
    fontSize: isMobile ? 13 : 11,
    textAlign: "center",
  };
  const disabled = !linked || pending;

  const row = (
    label: string, icon: string,
    quota: OverseerrQuota | null,
    unlim: boolean, onUnlim: (v: boolean) => void,
    limit: string, onLimit: (v: string) => void,
    days: string, onDays: (v: string) => void,
    onToggleSave: (v: boolean) => void,
  ) => {
    const used = quota?.used ?? 0;
    const lim = quota?.limit ?? null;
    const pct = lim ? Math.min(100, (used / lim) * 100) : 0;
    const atLimit = quota?.restricted ?? false;

    if (isMobile) {
      return (
        <div style={{ marginTop: 10, opacity: linked ? 1 : 0.45 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 6 }}>
            <Icon name={icon} size={13} color="var(--on-surface-variant)" />
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--on-surface-variant)", width: 42, flexShrink: 0 }}>{label}</span>
            {linked && !unlim && (
              <div style={{ flex: 1, minWidth: 48 }}>
                <ProgressBar pct={pct} color={atLimit ? "var(--amber)" : "var(--originator-court)"} h={5} />
              </div>
            )}
            <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: atLimit ? "var(--amber)" : "var(--on-surface-variant)" }}>
              {used}/{lim ?? "∞"}
            </span>
          </div>
          {linked && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, paddingLeft: 20 }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer", userSelect: "none", fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--on-surface-variant)" }}>
                <input data-changes type="checkbox" checked={unlim} disabled={pending} onChange={(e) => { onUnlim(e.target.checked); onToggleSave(e.target.checked); }} style={{ width: 16, height: 16, accentColor: "var(--primary)" }} />
                Unlimited
              </label>
              {!unlim && (
                <>
                  <input data-changes type="number" min={1} value={limit} disabled={disabled} onChange={(e) => onLimit(e.target.value)} onBlur={() => save()} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} aria-label={`${label} quota limit`} style={inpStyle} />
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--on-surface-variant)" }}>/</span>
                  <input data-changes type="number" min={1} value={days} disabled={disabled} onChange={(e) => onDays(e.target.value)} onBlur={() => save()} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} aria-label={`${label} quota days`} style={inpStyle} />
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--on-surface-variant)" }}>days</span>
                </>
              )}
            </div>
          )}
        </div>
      );
    }

    return (
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 7, opacity: linked ? 1 : 0.45 }}>
        <Icon name={icon} size={12} color="var(--on-surface-variant)" />
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--on-surface-variant)", width: 32, flexShrink: 0 }}>{label}</span>
        {linked && !unlim && <div style={{ width: 48, flexShrink: 0 }}><ProgressBar pct={pct} color={atLimit ? "var(--amber)" : "var(--originator-court)"} h={4} /></div>}
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: atLimit ? "var(--amber)" : "var(--on-surface-variant)", flexShrink: 0 }}>{used}/{lim ?? "∞"}</span>
        <span style={{ flex: 1 }} />
        {linked && (
          <>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 3, cursor: "pointer", userSelect: "none", fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--on-surface-variant)" }}>
              <input data-changes type="checkbox" checked={unlim} disabled={pending} onChange={(e) => { onUnlim(e.target.checked); onToggleSave(e.target.checked); }} style={{ width: 12, height: 12, accentColor: "var(--primary)" }} />
              ∞
            </label>
            {!unlim && (
              <>
                <input data-changes type="number" min={1} value={limit} disabled={disabled} onChange={(e) => onLimit(e.target.value)} onBlur={() => save()} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} aria-label={`${label} quota limit`} style={inpStyle} />
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--on-surface-variant)" }}>/</span>
                <input data-changes type="number" min={1} value={days} disabled={disabled} onChange={(e) => onDays(e.target.value)} onBlur={() => save()} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} aria-label={`${label} quota days`} style={{ ...inpStyle, width: 30 }} />
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--on-surface-variant)" }}>d</span>
              </>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <div style={{ marginTop: 11 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
        <Eyebrow>Requests</Eyebrow>
        {!linked && <span style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, color: "var(--amber)" }}>no Overseerr account</span>}
      </div>
      {row("Movies", "movie", movieQuota, movieUnlim, setMovieUnlim, movieLimit, setMovieLimit, movieDays, setMovieDays, (v) => save({ mu: v }))}
      {row("TV", "live_tv", tvQuota, tvUnlim, setTvUnlim, tvLimit, setTvLimit, tvDays, setTvDays, (v) => save({ tu: v }))}
    </div>
  );
}

function Person({ u, you }: { u: User; you: boolean }) {
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
        <Avatar name={u.name} src={u.avatar} size={38} color={u.role === "admin" ? "var(--primary)" : "var(--originator-court)"} you={you} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <span style={{ fontFamily: "var(--font-headline)", fontWeight: 800, fontSize: 14, color: "var(--on-surface)" }}>{u.name}</span>
            {u.role === "admin" && <Pill tone="primary">Admin</Pill>}
          </div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--on-surface-variant)", overflowWrap: "anywhere" }}>{u.email}</div>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        {u.groups.map((g) => (
          <Chip key={g} icon="group">
            {g}
          </Chip>
        ))}
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: "var(--font-mono)", fontSize: 11, color: u.linked ? "var(--originator-own)" : "var(--amber)" }}>
          <Icon name={u.linked ? "link" : "link_off"} size={13} />
          {u.linked ? "linked" : "unlinked"}
        </span>
      </div>
    </>
  );
}

const Limits = ({ u, isMobile }: { u: User; isMobile: boolean }) => (
  <QuotaEditor userId={u.id} linked={u.linked} movieQuota={u.movieQuota} tvQuota={u.tvQuota} isMobile={isMobile} />
);

function MemberTable({ users, youId, approvals }: { users: User[]; youId: string; approvals: Approvals }) {
  return (
    <div className="aerie-x-scroll">
      <table className="perm-table member-table">
        <thead>
          <tr>
            <th scope="col">Person</th>
            {APPROVAL_KINDS.map(({ kind, label }) => (
              <th scope="col" key={kind}>{label}</th>
            ))}
            <th scope="col">Limits</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => {
            const note = approvalNote(approvals, u.id);
            return (
              <tr key={u.id}>
                <td className="member-who">
                  <Person u={u} you={u.id === youId} />
                </td>
                {note ? (
                  <td colSpan={APPROVAL_KINDS.length}>
                    {note}
                    <ApprovalSaveError approvals={approvals} userId={u.id} />
                  </td>
                ) : (
                  APPROVAL_KINDS.map(({ kind, label }) => (
                    <td key={kind}>
                      <ApprovalChoice approvals={approvals} userId={u.id} person={u.name} kind={kind} label={label} />
                      {kind === "movies" && <ApprovalSaveError approvals={approvals} userId={u.id} />}
                    </td>
                  ))
                )}
                <td className="member-limits">
                  <Limits u={u} isMobile={false} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function MemberCards({ users, youId, approvals }: { users: User[]; youId: string; approvals: Approvals }) {
  return (
    <div className="member-cards">
      {users.map((u) => (
        <div key={u.id} className="member-card">
          <Person u={u} you={u.id === youId} />
          <Divider style={{ margin: "13px 0 11px" }} />
          {approvalNote(approvals, u.id) ??
            APPROVAL_KINDS.map(({ kind, label }) => (
              <div key={kind} className="member-row">
                <span className="member-row-label">{label}</span>
                <ApprovalChoice approvals={approvals} userId={u.id} person={u.name} kind={kind} label={label} />
              </div>
            ))}
          <ApprovalSaveError approvals={approvals} userId={u.id} />
          <Limits u={u} isMobile />
        </div>
      ))}
    </div>
  );
}

export function AdminMembers({ isMobile }: { isMobile: boolean }) {
  const { users } = useData();
  const { user } = usePortal();
  const approvals = useApprovals();
  // Admins are usually always approved, so the people with something to choose come first.
  const ordered = [...users].sort((a, b) => Number(a.role === "admin") - Number(b.role === "admin"));
  const List = isMobile ? MemberCards : MemberTable;
  return (
    <div className="member-page">
      <p className="perm-muted">
        Requests approved automatically start downloading straight away. The others wait for an OK in Requests.
      </p>
      {approvals.loadError && (
        <p role="alert" className="member-note">
          <span>{approvals.loadError}</span>
          <button type="button" className="btn btn-sm" style={{ minHeight: isMobile ? 44 : undefined }} onClick={approvals.reload}>
            Try again
          </button>
        </p>
      )}
      <List users={ordered} youId={user.id} approvals={approvals} />
      <p className="member-note">
        <Icon name="info" size={15} />
        <span>Whether a request needs an OK is stored in Overseerr, so it applies there too.</span>
      </p>
    </div>
  );
}
