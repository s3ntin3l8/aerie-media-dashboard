"use client";
// ============================================================
// AERIE — Requests view (per-user Overseerr)
// ============================================================
import React, { useState, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";
import type { DiscoverItem, MediaRequest, RequestStatus } from "@/lib/types";
import { usePortal } from "@/components/portal/PortalProvider";
import { useData, useRefresh } from "@/components/portal/DataProvider";
import { useRequestReview } from "@/components/hooks/useRequestReview";
import { Icon, Pill, Avatar, SearchField } from "@/components/primitives";
import { PageHeader, StatTile } from "@/components/views/shared";
import { Empty, REQ_TONE, REQ_LABEL } from "@/components/panels";
import { RequestModal } from "@/components/modals/RequestModal";
import { MediaDetailBody } from "@/components/modals/MediaDetailBody";
import { Toast } from "@/components/modals/Toast";
import { submitRequest, deleteRequest, editRequest } from "@/app/(portal)/requests/actions";
import { atLeast } from "@/lib/auth/sections";
import { UNLINKED_ACCOUNT } from "@/lib/display";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";

type RequestStatusFilter = "all" | "pending" | "approved" | "available" | "processing" | "failed";
type SortOrder = "added" | "modified";

function RequestCard({
  r, everyone, canApprove, isAdmin, portalUserId, onAct, onOpen, onCancel, onEdit,
}: {
  r: MediaRequest; everyone: boolean; canApprove: boolean; isAdmin: boolean; portalUserId: string;
  onAct: (id: string, action: "approve" | "decline") => void;
  onOpen: (r: MediaRequest) => void;
  onCancel: (r: MediaRequest) => void;
  onEdit: (r: MediaRequest) => void;
}) {
  const { users } = useData();
  const u = users.find((x) => x.id === r.portalUser);
  const isOwner = r.portalUser === portalUserId;
  const { levels } = usePortal();
  const mayRequest = atLeast(levels, "requests", "write");
  // Changing someone else's request stays admin-only. An approved request's download goes on,
  // so only `library` write may still delete it.
  const canCancel = mayRequest && (isAdmin || isOwner) && (r.status === "pending" || (r.status !== "available" && r.status !== "declined" && atLeast(levels, "library", "write")));
  const canEdit = mayRequest && (isAdmin || isOwner) && r.status === "pending";
  return (
    <div
      className="req-card"
      onClick={() => onOpen(r)}
      style={{ display: "flex", padding: 14, borderRadius: 14, background: "var(--surface-container-lowest)", border: "1px solid var(--outline-variant)", cursor: "pointer", transition: "border-color .15s, background .15s" }}
    >
      <MediaDetailBody
        title={r.title}
        kind={r.kind}
        art={r.art}
        variant="compact"
        meta={[r.kind === "series" ? "Series" : "Movie", String(r.year)]}
        badges={
          <>
            <Pill tone={REQ_TONE[r.status]}>{REQ_LABEL[r.status] ?? r.status}</Pill>
            {r.status === "available" && r.kind === "movie" && r.fileInfo && (() => {
              const res = r.fileInfo!.label.match(/\d+p/)?.[0];
              return res ? <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, fontWeight: 700, padding: "2px 6px", borderRadius: 6, background: "color-mix(in srgb, var(--originator-own) 15%, transparent)", color: "var(--originator-own)" }}>{res}</span> : null;
            })()}
          </>
        }
        footer={
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {everyone ? (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <Avatar name={u?.name ?? r.requesterName} src={u?.avatar ?? r.requesterAvatar} size={18} color="var(--originator-court)" />
                <span style={{ fontSize: 11.5, color: "var(--on-surface-variant)" }}>{u?.name ?? r.requesterName}</span>
              </span>
            ) : (
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--on-surface-variant)" }}>{r.id}</span>
            )}
            <span style={{ marginLeft: "auto", fontSize: 11, color: "var(--on-surface-variant)" }}>
              {r.eta ? <span style={{ color: "var(--originator-court)", fontWeight: 600 }}>{r.eta}</span> : `Requested ${r.requested}`}
            </span>
            {canApprove && r.status === "pending" && (
              <div style={{ display: "flex", gap: 5 }}>
                <button onClick={(e) => { e.stopPropagation(); onAct(r.id, "approve"); }} className="btn btn-tonal" style={{ color: "var(--originator-own)", background: "color-mix(in srgb, var(--originator-own) 12%, transparent)" }}>
                  Approve
                </button>
                <button onClick={(e) => { e.stopPropagation(); onAct(r.id, "decline"); }} className="btn btn-tonal" style={{ color: "var(--error)", background: "color-mix(in srgb, var(--error) 10%, transparent)" }}>
                  Decline
                </button>
              </div>
            )}
            {canEdit && (
              <button onClick={(e) => { e.stopPropagation(); onEdit(r); }} className="btn btn-ghost btn-sm" title="Edit seasons/quality" style={{ color: "var(--on-surface-variant)" }}>
                <Icon name="edit" size={14} />
              </button>
            )}
            {canCancel && (
              <button onClick={(e) => { e.stopPropagation(); onCancel(r); }} className="btn btn-ghost btn-sm" title="Cancel request" style={{ color: "var(--error)" }}>
                <Icon name="cancel" size={14} />
              </button>
            )}
          </div>
        }
      />
    </div>
  );
}

export function Requests() {
  const router = useRouter();
  const { role, levels, user } = usePortal();
  const { requests, users, issues, requestCounts } = useData();
  const everyone = atLeast(levels, "approvals", "read");
  const canApprove = atLeast(levels, "approvals", "write");
  const canOpenOverseerr = useVisibleServices("bare").some((s) => s.id === "overseerr");
  const me = users.find((u) => u.id === user.id) ?? users[0];
  const [filter, setFilter] = useState<RequestStatusFilter>("all");
  const [sort, setSort] = useState<SortOrder>("added");
  const [requesterFilter, setRequesterFilter] = useState<string | null>(null);
  const [reqModal, setReqModal] = useState<{ mode: "request" | "review" | "edit" | "detail"; request?: MediaRequest } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const { acted, onAct, applyActed } = useRequestReview();
  const refresh = useRefresh();
  useEffect(() => { if (!everyone) setRequesterFilter(null); }, [everyone]);
  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const handleCancel = (r: MediaRequest) => {
    void deleteRequest(r.id).then((res) => { flash(res.message); if (res.ok) refresh(); });
  };

  const base = everyone ? requests : requests.filter((r) => r.portalUser === user.id);
  const requesters = useMemo(() => {
    const map = new Map<string, { name: string; count: number }>();
    for (const r of base) {
      const key = r.portalUser ?? r.requesterEmail ?? r.id;
      if (!map.has(key)) map.set(key, { name: r.requesterName ?? r.user, count: 0 });
      map.get(key)!.count++;
    }
    return [...map.entries()]
      .map(([key, v]) => ({ key, ...v }))
      .sort((a, b) => b.count - a.count);
  }, [base]);
  const sorted = sort === "modified"
    ? [...base].sort((a, b) => (b.modified ?? b.requested).localeCompare(a.modified ?? a.requested))
    : base;
  const statusFiltered = applyActed(sorted).filter((r) => (filter === "all" ? true : r.status === filter));
  const filtered = requesterFilter
    ? statusFiltered.filter((r) => (r.portalUser ?? r.requesterEmail ?? r.id) === requesterFilter)
    : statusFiltered;

  const localCounts = {
    all: base.length,
    pending: base.filter((r) => r.status === "pending" && !acted[r.id]).length,
    approved: base.filter((r) => (acted[r.id] || r.status) === "approved").length,
    available: base.filter((r) => r.status === "available").length,
    processing: base.filter((r) => r.status === "processing").length,
    failed: base.filter((r) => r.status === "failed").length,
  };
  const counts = everyone && requestCounts ? {
    all: requestCounts.total,
    pending: requestCounts.pending,
    approved: requestCounts.approved,
    available: requestCounts.available,
    processing: requestCounts.processing,
    failed: requestCounts.failed,
  } : localCounts;

  return (
    <section style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", background: "var(--surface)" }}>
      <PageHeader
        eyebrow={everyone ? "All members" : "Your library"}
        title={canApprove ? "Requests & Approvals" : everyone ? "All Requests" : "My Requests"}
        icon="playlist_add"
        accent="var(--originator-court)"
        sub={canApprove ? "Approve incoming requests and track fulfilment across all members." : everyone ? "Track requests and fulfilment across all members." : "Track what you’ve asked for and what’s ready to watch."}
      >
        <SearchField asButton onClick={() => setReqModal({ mode: "request" })} placeholder="Search movies & shows to request…" width={300} />
        {canOpenOverseerr && (
          <button onClick={() => router.push("/s/overseerr")} className="btn btn-secondary btn-sm">
            <Icon name="open_in_full" size={15} /> Open Overseerr
          </button>
        )}
      </PageHeader>

      {!everyone && me && !me.linked && (
        <div style={{ margin: "16px 32px 0", padding: "12px 16px", borderRadius: 12, display: "flex", alignItems: "center", gap: 12, background: "color-mix(in srgb, var(--amber) 10%, transparent)", border: "1px solid color-mix(in srgb, var(--amber) 30%, transparent)" }}>
          <Icon name="link_off" size={18} color="var(--amber)" />
          <div style={{ flex: 1, fontSize: 12.5, color: "var(--on-surface)" }}>
            {UNLINKED_ACCOUNT}
          </div>
        </div>
      )}

      <div className="custom-scrollbar" style={{ flex: 1, overflowY: "auto" }}>
        <div className="aerie-page-pad aerie-page-pad--wide" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div className="aerie-stat-row">
            {everyone ? (
              <>
                <StatTile label="Pending" value={counts.pending} color="var(--amber)" icon="pending" />
                <StatTile label="Approved" value={counts.approved} color="var(--originator-court)" icon="check_circle" />
                <StatTile label="Available" value={counts.available} color="var(--originator-own)" icon="download_done" />
                {issues && issues.open > 0 ? (
                  <StatTile label="Open issues" value={issues.open} color="var(--error)" icon="report" />
                ) : users.length > 0 && (
                  <StatTile label="Members" value={users.length - 1} color="var(--on-surface)" icon="group" />
                )}
              </>
            ) : (
              <>
                {me?.movieQuota != null && <StatTile label="Movies" value={`${me.movieQuota.used}/${me.movieQuota.limit ?? "∞"}`} color={me.movieQuota.restricted ? "var(--amber)" : "var(--originator-court)"} icon="movie" />}
                {me?.tvQuota != null && <StatTile label="TV quota" value={`${me.tvQuota.used}/${me.tvQuota.limit ?? "∞"}`} color={me.tvQuota.restricted ? "var(--amber)" : "var(--originator-court)"} icon="live_tv" />}
                <StatTile label="Pending" value={counts.pending} color="var(--amber)" icon="pending" />
                <StatTile label="Available" value={counts.available} color="var(--originator-own)" icon="download_done" />
              </>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {([
              ...["all", "pending", "approved", "available"] as RequestStatusFilter[],
              ...(everyone ? ["processing", "failed"] as RequestStatusFilter[] : []),
            ]).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                style={{
                  fontFamily: "var(--font-body)",
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: "0.04em",
                  textTransform: "uppercase",
                  padding: "6px 13px",
                  borderRadius: 9999,
                  cursor: "pointer",
                  border: "1px solid " + (filter === f ? "color-mix(in srgb, var(--originator-court) 40%, transparent)" : "var(--outline-variant)"),
                  background: filter === f ? "color-mix(in srgb, var(--originator-court) 13%, transparent)" : "transparent",
                  color: filter === f ? "var(--originator-court)" : "var(--on-surface-variant)",
                }}
              >
                {f} <span style={{ fontFamily: "var(--font-mono)" }}>{counts[f as RequestStatusFilter] ?? 0}</span>
              </button>
            ))}
            <button
              onClick={() => setSort((s) => s === "added" ? "modified" : "added")}
              style={{ marginLeft: "auto", fontFamily: "var(--font-mono)", fontSize: 10.5, padding: "6px 10px", borderRadius: 9999, cursor: "pointer", border: "1px solid var(--outline-variant)", background: "transparent", color: "var(--on-surface-variant)", display: "inline-flex", alignItems: "center", gap: 5 }}
              title={sort === "added" ? "Sort by last modified" : "Sort by date added"}
            >
              <Icon name="swap_vert" size={13} />
              {sort === "added" ? "By date" : "By modified"}
            </button>
          </div>

          {everyone && requesters.length > 1 && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              {[{ key: null as string | null, name: "All", count: base.length }, ...requesters].map(({ key, name, count }) => (
                <button
                  key={key ?? "__all__"}
                  onClick={() => setRequesterFilter(key)}
                  style={{
                    fontFamily: "var(--font-body)",
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: "0.04em",
                    textTransform: "uppercase",
                    padding: "6px 13px",
                    borderRadius: 9999,
                    cursor: "pointer",
                    border: "1px solid " + (requesterFilter === key ? "color-mix(in srgb, var(--originator-court) 40%, transparent)" : "var(--outline-variant)"),
                    background: requesterFilter === key ? "color-mix(in srgb, var(--originator-court) 13%, transparent)" : "transparent",
                    color: requesterFilter === key ? "var(--originator-court)" : "var(--on-surface-variant)",
                  }}
                >
                  {name} <span style={{ fontFamily: "var(--font-mono)" }}>{count}</span>
                </button>
              ))}
            </div>
          )}

          {filtered.length === 0 ? (
            <Empty art icon="bookmark_border" line="No requests here" sub="Search above to request a movie or show." />
          ) : (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(330px, 1fr))", gap: 12 }}>
                {filtered.map((r) => (
                  <RequestCard
                    key={r.id} r={r} everyone={everyone} canApprove={canApprove} isAdmin={role === "admin"} portalUserId={user.id}
                    onAct={onAct}
                    onOpen={(req) => setReqModal({ mode: canApprove ? "review" : "detail", request: req })}
                    onCancel={handleCancel}
                    onEdit={(req) => setReqModal({ mode: "edit", request: req })}
                  />
                ))}
              </div>
              {everyone && requestCounts && requestCounts.total > requests.length && (
                <div style={{ textAlign: "center", fontSize: 11, color: "var(--on-surface-variant)", paddingTop: 4 }}>
                  Showing {requests.length} of {requestCounts.total} total requests
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {reqModal && (
        <RequestModal
          open
          mode={reqModal.mode === "edit" ? "request" : reqModal.mode}
          request={reqModal.mode === "review" || reqModal.mode === "detail" ? reqModal.request : undefined}
          initialPick={reqModal.mode === "edit" && reqModal.request ? {
            id: reqModal.request.id.replace(/^os-/, ""),
            title: reqModal.request.title,
            kind: reqModal.request.kind,
            year: reqModal.request.year,
            rating: 0,
            state: reqModal.request.status as RequestStatus,
            overview: reqModal.request.overview ?? "",
            art: reqModal.request.art,
            seasons: reqModal.request.seasons?.length ? Math.max(...reqModal.request.seasons) : undefined,
          } : undefined}
          initialSelectedSeasons={reqModal.mode === "edit" ? reqModal.request?.seasons : undefined}
          onClose={() => setReqModal(null)}
          onSubmit={async (pick: DiscoverItem, quality: string, seasons: Record<number, boolean>) => {
            const picked = Object.keys(seasons).filter((k) => seasons[Number(k)]).map(Number);
            if (reqModal.mode === "edit" && reqModal.request) {
              const r = await editRequest(reqModal.request.id, picked, quality);
              flash(r.message);
              if (r.ok) refresh();
              return r;
            }
            const r = await submitRequest(pick, picked, quality);
            flash(r.message);
            refresh();
            return r;
          }}
          onAct={onAct}
        />
      )}
      <Toast message={toast} />
    </section>
  );
}
