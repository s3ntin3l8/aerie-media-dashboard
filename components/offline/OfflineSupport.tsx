"use client";
// ============================================================
// AERIE — the shell's part of working without a connection
// Keeps the last known state on the device (lib/offline/store.ts),
// returns to the last page on a launch from the home screen, and says
// when Aerie is away. Draws nothing while all is well.
// ============================================================
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { usePortal } from "@/components/portal/PortalProvider";
import { signOutAction } from "@/app/(portal)/actions";
import { atLeast } from "@/lib/auth/sections";
import { canOpen } from "@/lib/nav";
import { requestStateText } from "@/lib/media/requestStatusTypes";
import type { MyRequests } from "@/lib/media/requestStatusTypes";
import type { SimpleStatus } from "@/lib/simpleStatus";
import { watchConnection, type Connection } from "@/lib/offline/connection";
import { disableChanges } from "@/lib/offline/guard";
import { endSession, leaveDevice } from "@/lib/offline/signOut";
import { claim, lastPath, pendingSignOut, ticket, write } from "@/lib/offline/store";

/** Not at once: the page's own reads come first. */
const FIRST_SAVE_MS = 3000;
const SAVE_EVERY_MS = 120_000;

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    // A redirect is the sign-in page.
    return res.ok && !res.redirected ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Reads the person's own requests and the simple status and stores what a page without a connection shows.
 *  Always as themselves, not through useViewerUrl(): that page outlives the browser tab, a preview doesn't. */
export async function saveLastKnown(userId: string, may: { requests: boolean; status: boolean }): Promise<void> {
  const token = ticket(userId);
  if (!token) return;
  const [requests, status] = await Promise.all([
    may.requests ? getJson<MyRequests>("/api/requests/mine") : null,
    may.status ? getJson<SimpleStatus>("/api/status/simple") : null,
  ]);
  const at = Date.now();
  write(token, {
    // What the person may no longer read is deleted; a failed read keeps what was there.
    ...(!may.requests
      ? { requests: undefined }
      : requests?.ok
        ? { requests: { at, items: requests.items.map((r) => ({ title: r.title, year: r.year, text: requestStateText(r) })) } }
        : {}),
    ...(!may.status
      ? { status: undefined }
      : status && status.answers.length > 0
        ? {
            status: {
              at,
              value: {
                headline: status.headline,
                detail: status.detail,
                answers: status.answers.map(({ title, word, text, tone }) => ({ title, word, text, tone })),
              },
            },
          }
        : {}),
  });
}

const TEXT: Record<Exclude<Connection, "online">, string> = {
  offline: "No connection. Changes wait until you're back online.",
  unreachable: "Aerie can't be reached. Changes wait until it answers again.",
};

export function OfflineSupport() {
  const { user, levels } = usePortal();
  const pathname = usePathname();
  const router = useRouter();
  const [connection, setConnection] = useState<Connection>("online");
  const launched = useRef(false);
  const signedIn = user.id !== "anon";
  // The person's own levels, not those of an admin's preview as a member.
  const requests = atLeast(user.levels, "requests", "read");
  const status = atLeast(user.levels, "system", "read");

  useEffect(() => watchConnection(setConnection), []);
  useEffect(() => (connection === "online" ? undefined : disableChanges()), [connection]);

  // Whose the device's data is; a sign-out that never reached the server is completed first.
  useEffect(() => {
    if (!signedIn) return;
    // Every new sign-in passes /login, which clears the note: still set, this is the same session.
    if (pendingSignOut()) {
      leaveDevice();
      void endSession(signOutAction);
      return;
    }
    claim(user.id);
  }, [signedIn, user.id]);

  // The page to return to. A launch from the home screen carries `launch=home` (app/manifest.ts);
  // a link or a notification doesn't, so it is never overridden.
  useEffect(() => {
    if (!signedIn) return;
    if (!launched.current) {
      launched.current = true;
      if (pathname === "/" && new URLSearchParams(window.location.search).get("launch") === "home") {
        const back = lastPath(user.id);
        router.replace(back && canOpen(back, levels) ? back : "/");
        return;
      }
    }
    write(ticket(user.id), { path: { at: Date.now(), href: pathname } });
  }, [pathname, signedIn, user.id, levels, router]);

  useEffect(() => {
    if (!signedIn || connection !== "online") return;
    const save = () => {
      if (!document.hidden) void saveLastKnown(user.id, { requests, status });
    };
    const first = setTimeout(save, FIRST_SAVE_MS);
    const every = setInterval(save, SAVE_EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [signedIn, user.id, requests, status, connection]);

  return (
    <div role="status" className="aerie-offline-status">
      {connection !== "online" && <p className="aerie-offline-banner">{TEXT[connection]}</p>}
    </div>
  );
}
