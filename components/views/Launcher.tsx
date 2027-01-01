"use client";
// ============================================================
// AERIE — Service embed/launch view (/s/[id])
// The browse+launch grid formerly here (Launcher/LauncherCard)
// lives in components/views/system/ (the System page). This file now only hosts the /s/[id] embed host.
// It draws no bar: the app's name and tools are in the shell's top bar.
// ============================================================
import { useEffect, useSyncExternalStore } from "react";
import { catColor } from "@/lib/categories";
import type { Service } from "@/lib/types";
import { usePortal } from "@/components/portal/PortalProvider";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";
import { usePageTitle } from "@/components/hooks/usePageTitle";
import { PortalNotFound } from "@/components/views/NotFound";
import { useEmbedProbe } from "@/components/hooks/useEmbedProbe";
import { Icon } from "@/components/primitives";
import { ServiceLogo } from "@/components/ServiceLogo";
import { onAppReload } from "@/components/portal/appReload";
import { markReady } from "@/components/portal/readyApps";
import { useDeepLink } from "@/components/portal/useDeepLink";

// ── Service view (embed iframe tab OR launch) ──────────────
// Embeddable services render a real <iframe src="{scheme}://{host}">; the
// iframe load is the ground-truth embed check (see ServiceView). Non-embeddable
// services fall through to the launch screen. (Traefik must rewrite
// frame-ancestors + forward-auth for the host — see docs/EMBEDDING.md.)
export function ServiceViewById({ serviceId }: { serviceId: string }) {
  const s = useVisibleServices("bare").find((x) => x.id === serviceId);
  usePageTitle(s?.name);
  // The server answers 404 first; this covers a service that disappears while open.
  if (!s) return <PortalNotFound />;
  // Embeds are owned by the persistent EmbedHost (mounted in the shell); the page renders
  // nothing for them and lets EmbedHost overlay.
  if (s.embeddable) return null;
  return <ServiceView s={s} />;
}

// EMBED_LOAD_TIMEOUT_MS and EMBED_BADGE constants live in
// components/hooks/useEmbedProbe.ts (source of truth).
// ServiceView consumes the hook.

// False on the server and while hydrating. A server-rendered iframe can finish loading before
// React listens for `load`; it would then count as never loaded and end in the sign-in message.
const noSubscription = () => () => {};
const useInBrowser = () => useSyncExternalStore(noSubscription, () => true, () => false);

export function ServiceView({ s, deepPath, background = false, onLoaded }: {
  s: Service;
  deepPath?: string;
  /** loading in advance, never opened so far */
  background?: boolean;
  onLoaded?: (id: string) => void;
}) {
  const { paletteOpen, modalOpen, theme } = usePortal();
  const inBrowser = useInBrowser();
  const c = catColor(s.cat);
  const url = `${s.scheme}://${s.host}`;
  // The iframe src: base origin, or a deep path when one is supplied. A plain re-render
  // with no deepPath leaves a kept frame untouched.
  const { frameRef, frameSrc } = useDeepLink(s.scheme, s.host, deepPath);

  const { embedState, badge, onLoad, onError, reload, reloadKey } = useEmbedProbe(s, { background });
  const loaded = embedState === "ok";
  const embedFailed = embedState === "unverified";
  useEffect(() => {
    if (loaded) return markReady(s.id);
  }, [loaded, s.id]);

  // The reload button sits in the top bar.
  useEffect(() => (s.embeddable ? onAppReload(s.id, reload) : undefined), [s.id, s.embeddable, reload]);

  // Self-heal: when a failed embed (likely an expired upstream SSO session that redirected the
  // frame to a login page that refuses framing) regains focus, reload it. The user re-authenticates
  // top-level in another tab; returning here issues a fresh navigation with the now-valid cookie.
  // We only subscribe while failed, so healthy/keep-alive embeds are never reloaded on a tab switch.
  useEffect(() => {
    if (!s.embeddable || embedState !== "unverified") return;
    const onReturn = () => {
      if (document.visibilityState === "visible") reload();
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [s.embeddable, embedState, reload]);

  return (
    <section style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", background: "var(--surface)" }}>
      {s.embeddable ? (
        <div className="aerie-app-frame">
          {!loaded && !embedFailed && (
            <div data-embed-loading="" style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, zIndex: 1 }}>
              <Icon name="sync" size={28} color={c} style={{ animation: "aerieSpin 1s linear infinite" }} />
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--on-surface-variant)" }}>Loading {s.name}…</span>
            </div>
          )}
          {/* The iframe never loaded in time. Most often the upstream SSO session expired and
              the frame got redirected to a login page that refuses framing (e.g. Google OAuth).
              Re-authenticate top-level in a new tab; returning here auto-reloads the embed. */}
          {!loaded && embedFailed && (
            <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, zIndex: 1, padding: 32, textAlign: "center" }}>
              <Icon name="lock_reset" size={30} color={badge.color} />
              <div style={{ fontFamily: "var(--font-headline)", fontWeight: 700, fontSize: 15, color: "var(--on-surface)" }}>Session may have expired</div>
              <div style={{ fontFamily: "var(--font-mono)", fontSize: 12, color: "var(--on-surface-variant)", maxWidth: 380 }}>
                The embedded view couldn’t load — your single sign-on session for this service has likely expired (or it may just be slow, or not allow framing). Re-authenticate in a new tab, then come back; the embed reloads itself. Or retry now.
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                <a href={url} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm" style={{ color: "var(--primary)" }}>
                  <Icon name="open_in_new" size={15} /> Re-authenticate
                </a>
                <button type="button" onClick={reload} className="btn btn-secondary btn-sm">
                  <Icon name="refresh" size={15} /> Retry
                </button>
              </div>
            </div>
          )}
          {/* Real embed. Traefik must serve this host with a frame-ancestors
              CSP allowing the portal origin + forward-auth (see docs/EMBEDDING.md). */}
          {inBrowser && (
            <iframe
              ref={frameRef}
              key={reloadKey}
              src={frameSrc}
              title={`${s.name} (embedded)`}
              // Delegate the Permissions-Policy features the embedded player needs —
              // without these a cross-origin iframe can't enter fullscreen, PiP, etc.
              // (e.g. Plex's fullscreen button silently no-ops). allowFullScreen covers
              // older Safari that predates the `allow` attribute.
              // A page loading in advance may not take the focus on its own (where the browser
              // knows the policy; useFocusGuard covers the rest).
              allow={`fullscreen; picture-in-picture; autoplay; encrypted-media; clipboard-write${background ? "; focus-without-user-activation 'none'" : ""}`}
              allowFullScreen
              onLoad={() => {
                onLoad();
                onLoaded?.(s.id);
              }}
              // onError rarely fires for cross-origin frame blocks, but when it
              // does, resolve immediately instead of waiting out the timeout.
              onError={onError}
              // colorScheme: what an app that follows the device reads as prefers-color-scheme.
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: "none", colorScheme: theme, opacity: loaded ? 1 : 0, transition: "opacity var(--dur-base)" }}
            />
          )}
          {/* Iframes paint in their own compositing layer and ignore z-index from the
              parent document. This transparent div sits in the parent stacking context
              so it covers the iframe when any portal overlay is open, letting the
              palette/modal backdrop-filter blur work correctly. */}
          {(paletteOpen || modalOpen) && (
            <div style={{ position: "absolute", inset: 0, zIndex: 2 }} />
          )}
        </div>
      ) : (
        <LaunchScreen s={s} />
      )}
    </section>
  );
}

export function LaunchScreen({ s }: { s: Service }) {
  return (
    <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 32, background: "var(--surface)" }}>
      <div style={{ width: "100%", maxWidth: 440, textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center" }}>
        <div style={{ marginBottom: 20 }}>
          <ServiceLogo service={s} size={72} radius={20} />
        </div>
        <h2 style={{ fontFamily: "var(--font-headline)", fontWeight: 800, fontSize: 22, color: "var(--on-surface)" }}>{s.name} opens in a new tab</h2>
        <p style={{ fontSize: 13.5, lineHeight: 1.6, color: "var(--on-surface-variant)", marginTop: 10, maxWidth: 360 }}>
          {s.id === "plex"
            ? "Plex is hosted on plex.tv and can’t be framed, so it launches externally — you stay signed in via your Plex account."
            : "This service is externally hosted and can’t be embedded, so it launches in a new tab."}
        </p>
        <a href={`https://${s.host}`} target="_blank" rel="noreferrer" className="btn btn-primary" style={{ marginTop: 22, padding: "12px 22px" }}>
          <Icon name="open_in_new" size={18} /> Launch {s.name}
        </a>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 18, fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--on-surface-variant)" }}>
          <Icon name="link" size={13} /> {s.host}
        </div>
      </div>
    </div>
  );
}
