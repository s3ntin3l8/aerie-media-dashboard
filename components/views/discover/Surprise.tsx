"use client";
// ============================================================
// AERIE — "Surprise me": the button on Discover and its dialog
// Movie or series first, then one suggestion. A full page on a
// phone, with Watch at the bottom (styles/surprise.css).
// ============================================================
import Link from "next/link";
import React, { useEffect, useRef, useState } from "react";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { Icon } from "@/components/primitives";
import { ModalShell } from "@/components/modals/ModalShell";
import { AppLink } from "@/components/portal/AppLink";
import { usePortal } from "@/components/portal/PortalProvider";
import { TitleLink } from "@/components/title/TitleLink";
import { Loading, Skeleton, SkeletonLine } from "@/components/Skeleton";
import { useLinkCtx } from "@/components/hooks/useLinkCtx";
import { onSurpriseRequest } from "@/components/views/discover/surpriseRequest";
import { mediaLinks, type MediaLink } from "@/lib/media/links";
import { SKIP_MAX, type Surprise as Answer, type SurpriseKind, type SurpriseTitle } from "@/lib/media/surpriseTypes";
import { BusyButton } from "@/components/BusyButton";
import "@/styles/surprise.css";

const KINDS: { kind: SurpriseKind; label: string; icon: string }[] = [
  { kind: "movie", label: "Movie", icon: "movie" },
  { kind: "series", label: "Series", icon: "live_tv" },
];

const length = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`);

/** The icons are font ligatures: without this their names are read out as words. */
function Glyph({ name, size }: { name: string; size: number }) {
  return (
    <span aria-hidden="true" style={{ display: "contents" }}>
      <Icon name={name} size={size} />
    </span>
  );
}

export function Surprise() {
  const viewerUrl = useViewerUrl();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<SurpriseKind>();
  const [answer, setAnswer] = useState<Answer>();
  const [loading, setLoading] = useState(false);
  // What has been shown, so that it isn't shown again before the rest. Kept while the page is open.
  const shown = useRef<Record<SurpriseKind, string[]>>({ movie: [], series: [] });
  // Only the answer to the latest question counts.
  const asked = useRef(0);
  const opener = useRef<HTMLButtonElement>(null);
  // The button under the suggestion stays in place while the next one is read, so it keeps the focus.
  const again = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    (kind ? again : first).current?.focus();
  }, [kind]);
  useEffect(() => onSurpriseRequest(() => setOpen(true)), []);

  async function ask(of: SurpriseKind) {
    const question = ++asked.current;
    setKind(of);
    setLoading(true);
    let next: Answer = { status: "unavailable" };
    try {
      const skip = shown.current[of].join(",");
      const res = await fetch(viewerUrl(`/api/discover/surprise?kind=${of}${skip ? `&skip=${encodeURIComponent(skip)}` : ""}`), { cache: "no-store" });
      if (res.ok) next = (await res.json()) as Answer;
    } catch {
      // said below
    }
    if (question !== asked.current) return;
    if (next.status === "ok") {
      shown.current[of] = [...(next.restarted ? [] : shown.current[of]), next.title.id].slice(-SKIP_MAX);
    }
    setAnswer(next);
    setLoading(false);
  }

  function close() {
    asked.current++;
    setOpen(false);
    setKind(undefined);
    setAnswer(undefined);
    setLoading(false);
    opener.current?.focus();
  }

  const found = !loading && answer?.status === "ok" ? answer : undefined;
  // The buttons stay as they were while the next one is read.
  const before = answer?.status === "ok" ? answer : undefined;
  const none = answer?.status === "none";
  const label = none ? "Choose again" : before ? "Another one" : "Try again";
  let footer: React.ReactNode = null;
  if (kind) {
    footer = (
      <div className="surp-foot btn-foot">
        {before && <Watch title={before.title} />}
        <BusyButton
          ref={again}
          className={`btn ${before || none ? "btn-tonal" : "btn-primary"} surp-action`}
          busy={loading}
          busyText="Looking"
          onClick={() => {
            if (!none) return void ask(kind);
            setKind(undefined);
            setAnswer(undefined);
          }}
        >
          {!none && <Glyph name="refresh" size={18} />} {label}
        </BusyButton>
      </div>
    );
  }

  return (
    <div className="surp-entry">
      <button ref={opener} type="button" className="btn btn-tonal surp-open" onClick={() => setOpen(true)}>
        <Glyph name="casino" size={20} /> Surprise me
      </button>
      {open && (
        <ModalShell open sheet onClose={close} width={640} title="Surprise me" footer={footer}>
          <div className="surp" aria-busy={loading}>
            {!kind ? (
              <div className="surp-kinds" role="group" aria-label="What would you like?">
                <p>What would you like?</p>
                {KINDS.map((k) => (
                  <button key={k.kind} ref={k.kind === KINDS[0].kind ? first : undefined} type="button" className="btn btn-tonal surp-kind" onClick={() => ask(k.kind)}>
                    <Glyph name={k.icon} size={28} /> {k.label}
                  </button>
                ))}
              </div>
            ) : loading ? (
              <Picking />
            ) : found ? (
              <Suggestion key={found.title.id} title={found.title} unwatched={found.unwatched} />
            ) : (
              <NoSuggestion answer={answer} />
            )}
          </div>
        </ModalShell>
      )}
    </div>
  );
}

const SERVER_NAMES = { plex: "Plex", jellyfin: "Jellyfin" };

/** Why there is no suggestion. */
function NoSuggestion({ answer }: { answer: Answer | undefined }) {
  const { role } = usePortal();
  // Only servers the person may see are named; without one there is nothing to say about accounts.
  const servers = answer?.status === "no-account" ? answer.servers.map((s) => SERVER_NAMES[s]).join(" or ") : "";
  let text = "Nothing can be suggested right now.";
  if (answer?.status === "none") text = "There’s nothing left to suggest here.";
  else if (servers) text = `Aerie doesn’t know your ${servers} account yet.`;
  return (
    <div className="surp-note">
      <p role="status">{text}</p>
      {servers && role === "admin" && (
        <Link href="/admin/people" className="btn btn-tonal">
          Choose it under People
        </Link>
      )}
    </div>
  );
}

/** The shape of a suggestion, while one is picked. */
function Picking() {
  return (
    <Loading hold label="Looking for something…">
      <div className="surp-picture">
        <Skeleton w="100%" h="100%" radius={0} />
      </div>
      <div className="surp-body">
        <h3>
          <SkeletonLine w="60%" />
        </h3>
        <p className="surp-facts">
          <SkeletonLine w="30%" />
        </p>
        <p>
          <SkeletonLine w="100%" />
          <SkeletonLine w="80%" />
        </p>
      </div>
    </Loading>
  );
}

function Suggestion({ title, unwatched }: { title: SurpriseTitle; unwatched: boolean }) {
  // The wide picture, else the poster, else none.
  const [failed, setFailed] = useState<string[]>([]);
  const image = [title.backdrop, title.art].find((src) => src && !failed.includes(src));
  const facts = [title.year, title.runtime ? `${length(title.runtime)}${title.kind === "series" ? " an episode" : ""}` : null].filter(Boolean).join(" · ");
  return (
    <div role="status">
      <div className="surp-picture">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={image === title.art ? "surp-poster" : undefined} src={image} alt="" onError={() => setFailed((f) => [...f, image])} />
        ) : (
          <Glyph name={title.kind === "series" ? "live_tv" : "movie"} size={48} />
        )}
      </div>
      <div className="surp-body">
        <h3>
          <TitleLink kind={title.kind} tmdbId={title.tmdbId} tvdbId={title.tvdbId} art={title.art}>{title.title}</TitleLink>
        </h3>
        {facts && <p className="surp-facts">{facts}</p>}
        {unwatched && <p className="surp-new">You haven’t watched this yet.</p>}
        {title.overview && <p>{title.overview}</p>}
      </div>
    </div>
  );
}

function Watch({ title }: { title: SurpriseTitle }) {
  const linkCtx = useLinkCtx();
  const link: MediaLink | undefined = mediaLinks(
    { kind: title.kind, state: "available", plexUrl: title.plexUrl, jellyfinItemId: title.jellyfinItemId },
    linkCtx,
  ).find((l) => l.role === "watch");
  if (!link) return null;
  const inner = (
    <>
      <Glyph name="play_arrow" size={20} /> Watch
    </>
  );
  return link.kind === "external" ? (
    <a className="btn btn-primary surp-action" href={link.href} target="_blank" rel="noreferrer">{inner}</a>
  ) : (
    <AppLink className="btn btn-primary surp-action" app={link.svc} at={link.deepPath}>{inner}</AppLink>
  );
}
