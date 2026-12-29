"use client";
// ============================================================
// AERIE — Request modal (ported from RequestModal.jsx)
//   mode 'review' : admin approves/declines a pending request with a note
//   mode 'detail' : a look at a request, or at a title
// Asking for a title is components/requests/RequestDialog.tsx.
// Approve/decline reuse the optimistic path in the Requests view.
// ============================================================
import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { DiscoverItem, DiscoverState, MediaRequest, User } from "@/lib/types";
import { Icon, Pill, Eyebrow, Avatar, Chip } from "@/components/primitives";
import { ModalShell, Field, fieldInput } from "@/components/modals/ModalShell";
import { MediaDetailBody } from "@/components/modals/MediaDetailBody";
import { MediaLinks } from "@/components/modals/MediaLinks";
import { useMediaArrDetail, arrBadges, ArrQuality } from "@/components/modals/ArrDetailSection";
import { mediaLinks, linkCtxFromServices } from "@/lib/media/links";
import { useData } from "@/components/portal/DataProvider";
import { usePortal } from "@/components/portal/PortalProvider";
import { atLeast } from "@/lib/auth/sections";
import { REQ_TONE as RQ_TONE, REQ_LABEL as RQ_LABEL } from "@/lib/display";

const REQ_C = "var(--originator-court)";

function StateBadge({ state }: { state: DiscoverState | null }) {
  if (!state) return null;
  if (state === "partial") return <Pill tone="originator-court">Partly available</Pill>;
  return <Pill tone={RQ_TONE[state]}>{RQ_LABEL[state]}</Pill>;
}

function InfoStep({ pick, serviceLinks }: { pick: DiscoverItem; serviceLinks?: React.ReactNode }) {
  const detail = useMediaArrDetail({ kind: pick.kind, tmdbId: Number(pick.id) || undefined, arrId: pick.arrId });
  const arrB = arrBadges(detail);
  const badges = pick.state || arrB ? (
    <>
      {pick.state && <StateBadge state={pick.state} />}
      {arrB}
    </>
  ) : undefined;
  return (
    <div style={{ padding: "18px 20px 22px" }}>
      <MediaDetailBody
        title={pick.title}
        kind={pick.kind}
        art={pick.art}
        variant="full"
        showTitle
        serviceLinks={serviceLinks}
        meta={[pick.kind === "series" ? "Series" : "Movie", String(pick.year)]}
        rating={pick.rating}
        badges={badges}
        genres={detail?.genres}
        overview={pick.overview || undefined}
      >
        <ArrQuality kind={pick.kind} detail={detail} available={pick.state === "available" || pick.state === "partial"} />
      </MediaDetailBody>
    </div>
  );
}

function ResultPanel({ icon, color, title, body, onClose }: { icon: string; color: string; title: string; body: React.ReactNode; onClose: () => void }) {
  return (
    <div style={{ padding: "36px 26px 30px", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center" }}>
      <div style={{ width: 56, height: 56, borderRadius: 9999, display: "flex", alignItems: "center", justifyContent: "center", background: `color-mix(in srgb, ${color} 16%, transparent)`, marginBottom: 16 }}>
        <Icon name={icon} size={30} color={color} />
      </div>
      <h3 style={{ fontFamily: "var(--font-headline)", fontWeight: 800, fontSize: 18, color: "var(--on-surface)" }}>{title}</h3>
      <p style={{ fontSize: 13, color: "var(--on-surface-variant)", marginTop: 7, maxWidth: 350, lineHeight: 1.5 }}>{body}</p>
      <div style={{ display: "flex", gap: 8, marginTop: 22 }}>
        <button onClick={onClose} className="btn btn-primary btn-sm">
          Done
        </button>
      </div>
    </div>
  );
}

function ReviewBody({ req, note, setNote, requester, serviceLinks, readOnly }: { req: MediaRequest; note: string; setNote: (v: string) => void; requester?: User; serviceLinks?: React.ReactNode; readOnly?: boolean }) {
  const u = requester;
  const detail = useMediaArrDetail({ kind: req.kind, tmdbId: req.tmdbId, arrId: req.arrId });
  const fact = (label: string, value: React.ReactNode, mono?: boolean) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      <Eyebrow>{label}</Eyebrow>
      <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--on-surface)", fontFamily: mono ? "var(--font-mono)" : "var(--font-body)" }}>{value}</span>
    </div>
  );
  return (
    <div style={{ padding: "18px 20px 20px", display: "flex", flexDirection: "column", gap: 18 }}>
      <div>
        <MediaDetailBody
          title={req.title}
          kind={req.kind}
          art={req.art}
          variant="full"
          showTitle
          serviceLinks={serviceLinks}
          titleRight={<Pill tone={RQ_TONE[req.status]}>{RQ_LABEL[req.status]}</Pill>}
          meta={[req.kind === "series" ? "Series" : "Movie", String(req.year), req.id]}
          badges={arrBadges(detail) ?? undefined}
          genres={detail?.genres}
          overview={req.overview || undefined}
        />
      </div>
      {!readOnly && (u || req.requesterName) && (
        <div style={{ display: "flex", alignItems: "center", gap: 11, padding: "11px 14px", borderRadius: 12, border: "1px solid var(--outline-variant)", background: "var(--surface-container-lowest)" }}>
          <Avatar name={u?.name ?? req.requesterName} src={u?.avatar ?? req.requesterAvatar} size={36} color={REQ_C} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
              <span style={{ fontFamily: "var(--font-headline)", fontWeight: 800, fontSize: 13.5, color: "var(--on-surface)" }}>{u?.name ?? req.requesterName}</span>
              {(u?.groups || []).map((g) => (
                <Chip key={g} icon="group">
                  {g}
                </Chip>
              ))}
            </div>
            {u?.email && <div style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, color: "var(--on-surface-variant)", marginTop: 1 }}>{u.email}</div>}
          </div>
          {u && (() => {
            const quota = req.kind === "series" ? u.tvQuota : u.movieQuota;
            if (!quota) return null;
            return (
              <div style={{ textAlign: "right" }}>
                <Eyebrow>{req.kind === "series" ? "TV quota" : "Movie quota"}</Eyebrow>
                <div style={{ fontFamily: "var(--font-mono)", fontSize: 12, fontWeight: 700, color: quota.restricted ? "var(--amber)" : "var(--on-surface)", marginTop: 3 }}>
                  {quota.used}/{quota.limit ?? "∞"}
                </div>
              </div>
            );
          })()}
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14, padding: "13px 15px", borderRadius: 12, background: "color-mix(in srgb, var(--surface-container) 50%, transparent)" }}>
        {fact("Requested", req.requested)}
        {fact("Quality", req.qualityProfile ?? "—", true)}
        {fact(
          req.kind === "series" ? "Seasons" : "Type",
          req.kind === "series"
            ? req.seasons && req.seasons.length > 0
              ? req.seasons.map((n) => `S${n}`).join(", ")
              : "All"
            : "Movie",
        )}
      </div>
      <ArrQuality kind={req.kind} detail={detail} fileInfoHint={req.fileInfo} available={req.status === "available"} />
      {!readOnly && (
        <Field label="Note to requester" hint="posted as a comment on the request">
          <textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Add a comment to the request…" style={{ ...fieldInput, resize: "vertical", fontFamily: "var(--font-body)", lineHeight: 1.5 }} />
        </Field>
      )}
    </div>
  );
}

export function RequestModal({
  open,
  mode,
  request,
  item,
  onClose,
  onAct,
  onEdit,
  onCancel,
}: {
  open: boolean;
  mode: "review" | "detail";
  request?: MediaRequest | null;
  /** `detail` of a title rather than of a request: nothing to decide, only to look at. */
  item?: DiscoverItem | null;
  onClose: () => void;
  onAct: (id: string, action: "approve" | "decline", note?: string, mediaOverseerrId?: number) => void;
  /** Opt-in (mobile): surface Edit/Cancel for the request owner/admin inside the review/detail
      sheet. Desktop keeps these on the request card and passes neither. */
  onEdit?: () => void;
  onCancel?: () => void;
}) {
  const { users, services } = useData();
  const { user, role, levels } = usePortal();
  const router = useRouter();
  // Without `approvals` write a review is only a look at the request.
  const canApprove = atLeast(levels, "approvals", "write");
  const review = mode === "review" && canApprove;
  // The server refuses a change without `requests` write; don't offer one.
  const mayRequest = atLeast(levels, "requests", "write");
  const detail = !review;

  // State-aware "open in" links (#27) — embed targets navigate the in-app embed.
  const linkCtx = linkCtxFromServices(services);
  const openServiceInApp = (svc: string, at?: string) =>
    router.push(at ? `/s/${svc}?at=${encodeURIComponent(at)}` : `/s/${svc}`);

  const [note, setNote] = useState("");
  const [decision, setDecision] = useState<"approved" | "declined" | null>(null);

  useEffect(() => {
    if (open) {
      setNote("");
      setDecision(null);
    }
  }, [open, mode, request?.id]);
  const act = (verdict: "approved" | "declined") => {
    if (request) onAct(request.id, verdict === "approved" ? "approve" : "decline", note || undefined, request.mediaOverseerrId);
    setDecision(verdict);
  };

  const requester = request ? users.find((u) => u.id === request.user) : undefined;

  const canAct = request?.status === "pending";

  // #27 — resolve links once. Service links (Overseerr/*arr) render in the body's
  // top bar; watch links (Plex/Jellyfin) render in the footer actions.
  const linkItem = request
    ? { kind: request.kind, state: request.status, tmdbId: request.tmdbId, plexUrl: request.plexUrl, jellyfinItemId: request.jellyfinItemId, serviceUrl: request.serviceUrl }
    : item
    ? { kind: item.kind, state: item.state, tmdbId: Number(item.id) || undefined, plexUrl: item.plexUrl, jellyfinItemId: item.jellyfinItemId, serviceUrl: item.serviceUrl }
    : null;
  const allLinks = linkItem ? mediaLinks(linkItem, linkCtx) : [];
  const serviceLinksNode = <MediaLinks links={allLinks.filter((l) => l.role === "service")} onOpenService={openServiceInApp} />;
  const watchLinks = allLinks.filter((l) => l.role === "watch");

  let footer: React.ReactNode = (
    <button onClick={onClose} className="btn btn-primary btn-sm" style={{ marginLeft: "auto" }}>
      Close
    </button>
  );
  if (review && request && !decision && canAct) {
    footer = (
      <>
        <button onClick={onClose} className="btn btn-ghost btn-sm" style={{ marginRight: "auto" }}>
          Cancel
        </button>
        <button onClick={() => act("declined")} className="btn btn-secondary btn-sm" style={{ color: "var(--error)" }}>
          <Icon name="block" size={15} /> Decline
        </button>
        <button onClick={() => act("approved")} className="btn btn-primary btn-sm">
          <Icon name="check" size={15} /> Approve
        </button>
      </>
    );
  }

  // Owner/admin Edit + Cancel — opt-in, surfaced inside the review/detail sheet (mobile). Mirrors
  // the desktop request-card permissions: edit a pending request, cancel a pending/approved one.
  if (request && (onEdit || onCancel) && !decision) {
    const isOwner = request.portalUser === user.id;
    const admin = role === "admin";
    // A movie has only its quality to change, which takes `library` write.
    const canEditReq = mayRequest && (admin || isOwner) && request.status === "pending" && (request.kind === "series" || atLeast(levels, "library", "write"));
    // An approved request's download goes on, so only `library` write may still delete it.
    const canCancelReq = mayRequest && (admin || isOwner) && (request.status === "pending" || (request.status !== "available" && request.status !== "declined" && atLeast(levels, "library", "write")));
    if ((onEdit && canEditReq) || (onCancel && canCancelReq)) {
      footer = (
        <>
          {onEdit && canEditReq && (
            <button onClick={onEdit} className="btn btn-secondary btn-sm">
              <Icon name="edit" size={15} /> Edit
            </button>
          )}
          {onCancel && canCancelReq && (
            <button onClick={onCancel} className="btn btn-secondary btn-sm" style={{ color: "var(--error)" }}>
              <Icon name="cancel" size={15} /> Cancel request
            </button>
          )}
          {footer}
        </>
      );
    }
  }

  // Watch actions (Plex/Jellyfin) sit on the left of the footer wherever the item is watchable.
  if (watchLinks.length > 0) {
    footer = (
      <>
        <MediaLinks links={watchLinks} onOpenService={openServiceInApp} />
        {footer}
      </>
    );
  }

  // The decision panel is a full takeover with its own actions — no shell footer.
  if (review && decision) footer = null;

  const reviewSubMap: Partial<Record<string, string>> = {
    approved: "Already approved — processing in the download queue.",
    processing: "Already approved — processing in the download queue.",
    available: "Already available in the library.",
    declined: "This request was declined.",
    failed: "This request failed to process.",
  };
  // A title's header follows its availability.
  const ITEM_HEADER: Record<string, { title: string; sub: string }> = {
    available: { title: "Available", sub: "Ready to watch." },
    partial: { title: "Partly available", sub: "Some episodes are ready to watch." },
    approved: { title: "Requested", sub: "In the queue — available soon." },
    processing: { title: "Requested", sub: "In the queue — available soon." },
    pending: { title: "Requested", sub: "Pending approval." },
    declined: { title: "Request declined", sub: "This request was declined." },
    failed: { title: "Request failed", sub: "This request failed to process." },
  };
  const itemHeader = !request ? (item?.state && ITEM_HEADER[item.state]) || { title: "Details", sub: "See if it’s already here." } : null;
  const title = review ? "Review request" : itemHeader?.title ?? "Request details";
  const sub = review
    ? (request && reviewSubMap[request.status]) ?? "Approve or decline — the member is notified."
    : itemHeader?.sub ?? (request && reviewSubMap[request.status]) ?? "Open it in a service, or watch when it's ready.";

  return (
    <ModalShell open={open} onClose={onClose} accent={REQ_C} icon="playlist_add" title={title} sub={sub} footer={footer} width={560}>
      {open && request ? (
        review && decision ? (
          <ResultPanel
            icon={decision === "approved" ? "check" : "block"}
            color={decision === "approved" ? "var(--originator-own)" : "var(--error)"}
            title={decision === "approved" ? "Request approved" : "Request declined"}
            body={
              <>
                <strong style={{ color: "var(--on-surface)" }}>{requester?.name ?? "The requester"}</strong>
                {decision === "approved" ? ` will be notified — ${request.title} is queued for download.` : ` will be notified that ${request.title} was declined.`}
              </>
            }
            onClose={onClose}
          />
        ) : (
          <ReviewBody req={request} note={note} setNote={setNote} requester={requester} readOnly={detail} serviceLinks={serviceLinksNode} />
        )
      ) : open && item ? (
        <InfoStep pick={item} serviceLinks={serviceLinksNode} />
      ) : null}
    </ModalShell>
  );
}
