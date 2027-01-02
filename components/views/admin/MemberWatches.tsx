"use client";
// ============================================================
// AERIE — Admin · People: with which accounts does a person watch?
// The servers as text, a select per server, and saving the choice.
// ============================================================
import React, { useCallback, useEffect, useRef, useState } from "react";
import { setWatchAccounts } from "@/app/(portal)/admin/account-actions";
import { useRefresh } from "@/components/portal/DataProvider";
import { useViewerUrl } from "@/components/hooks/useViewerUrl";
import { Loading, Skeleton } from "@/components/Skeleton";
import type { PersonAccounts, ServerAccount, WatchAccounts, WatchServer } from "@/lib/admin/watchAccountTypes";
import type { User } from "@/lib/types";

const SERVERS: { id: WatchServer; name: string; label: string; unread: string }[] = [
  { id: "plex", name: "Plex", label: "Plex account", unread: "Plex's accounts couldn't be read from Tautulli." },
  { id: "jellyfin", name: "Jellyfin", label: "Jellyfin account", unread: "Jellyfin's accounts couldn't be read." },
];

type Failure = { userId: string; server: WatchServer; text: string };

export interface Watches {
  /** `null` until it was read. */
  data: WatchAccounts | null;
  loadError: boolean;
  /** False once it is known that no media server is set up. */
  shown: boolean;
  failed: Failure | null;
  /** What is chosen: a change still being saved, or what is stored. */
  chosen: (userId: string, server: WatchServer) => string | null;
  saving: (userId: string, server: WatchServer) => boolean;
  reload: () => void;
  choose: (userId: string, server: WatchServer, account: string | null) => void;
}

const keyOf = (userId: string, server: WatchServer) => `${server}:${userId}`;

export function useWatchAccounts(): Watches {
  const refresh = useRefresh();
  const viewerUrl = useViewerUrl();
  const [data, setData] = useState<WatchAccounts | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [failed, setFailed] = useState<Failure | null>(null);
  const [changed, setChanged] = useState<Record<string, string | null>>({});
  const queue = useRef(Promise.resolve());
  // The newest change per select; an older one that ends later must not undo it.
  const latest = useRef(new Map<string, number>());
  const reads = useRef(0);

  const load = useCallback(async () => {
    const mine = ++reads.current;
    try {
      const res = await fetch(viewerUrl("/api/admin/watch-accounts"), { cache: "no-store" });
      // For admins only, so a preview as a member gets a 403: nothing to show then, and nothing that failed.
      if (!res.ok && res.status !== 403) throw new Error(`HTTP ${res.status}`);
      const next: WatchAccounts = res.ok ? await res.json() : { servers: {}, people: {} };
      if (mine !== reads.current) return;
      setData(next);
      setLoadError(false);
    } catch {
      // What was read before stays on the page.
      if (mine === reads.current) setLoadError(true);
    }
  }, [viewerUrl]);
  useEffect(() => {
    void load();
  }, [load]);

  const choose = (userId: string, server: WatchServer, account: string | null) => {
    const key = keyOf(userId, server);
    const mine = (latest.current.get(key) ?? 0) + 1;
    latest.current.set(key, mine);
    setFailed(null);
    setChanged((c) => ({ ...c, [key]: account }));
    // One after the other, so an older choice can't land on top of a newer one.
    queue.current = queue.current.then(async () => {
      const result = await setWatchAccounts({ userId, [server]: account }).catch(() => ({ ok: false as const, error: "The change couldn't be saved. Try again." }));
      if (result.ok) {
        setData((d) => d?.people[userId] ? { ...d, people: { ...d.people, [userId]: { ...d.people[userId], [server]: account } } } : d);
        refresh();
        // Somebody else may be found by e-mail now, or no longer.
        await load();
      }
      if (latest.current.get(key) !== mine) return;
      setChanged(({ [key]: _, ...rest }) => rest);
      if (!result.ok) setFailed({ userId, server, text: result.error });
    });
  };

  return {
    data,
    loadError,
    shown: !data || SERVERS.some((s) => data.servers[s.id] !== undefined),
    failed,
    chosen: (userId, server) => {
      const change = changed[keyOf(userId, server)];
      return change !== undefined ? change : (data?.people[userId]?.[server] ?? null);
    },
    saving: (userId, server) => changed[keyOf(userId, server)] !== undefined,
    reload: () => void load(),
    choose,
  };
}

export function WatchSaveError({ watches, userId, server }: { watches: Watches; userId: string; server?: WatchServer }) {
  const { failed } = watches;
  if (failed?.userId !== userId || (server && failed.server !== server)) return null;
  return (
    <p role="alert" className="perm-error member-error">
      {failed.text}
    </p>
  );
}

export function WatchesCell({ u, watches, open }: { u: User; watches: Watches; open: () => void }) {
  const { data, loadError, chosen } = watches;
  // The page says once that the accounts couldn't be read.
  if (!data) return loadError ? <span className="perm-muted">Not available</span> : <Loading><Skeleton w={130} h={14} radius={6} /></Loading>;
  const person = data.people[u.id];
  // Someone who appeared after the accounts were read.
  if (!person) return <span className="perm-muted">Reload to see their accounts.</span>;
  const on = SERVERS.filter((s) => data.servers[s.id] !== undefined && (chosen(u.id, s.id) || (s.id === "plex" && person.plexByEmail)));
  // Without Tautulli's list nobody can be found by e-mail, so "none" would be a guess.
  const unsure = data.servers.plex === null;
  return (
    <div className="member-limit">
      {on.length > 0 ? <span>{on.map((s) => s.name).join(", ")}</span> : <span className="perm-muted">{unsure ? "Not available" : "No account known"}</span>}
      <button type="button" className="btn btn-sm btn-secondary" aria-label={`${on.length > 0 ? "Change" : "Choose"} the accounts of ${u.name}`} onClick={open}>
        {on.length > 0 ? "Change" : "Choose"}
      </button>
    </div>
  );
}

function AccountSelect({ u, server, label, accounts, person, watches }: { u: User; server: WatchServer; label: string; accounts: ServerAccount[]; person: PersonAccounts; watches: Watches }) {
  const value = watches.chosen(u.id, server);
  const none = server === "jellyfin" ? "No account" : person.plexByEmail ? `Found by email: ${person.plexByEmail}` : "Not found by email";
  return (
    <div>
      <label>
        <span>{label}</span>
        <select data-changes className="perm-field" value={value ?? ""} aria-busy={watches.saving(u.id, server)} onChange={(e) => watches.choose(u.id, server, e.target.value || null)}>
          <option value="">{none}</option>
          {value && !accounts.some((a) => a.id === value) && <option value={value}>An account that no longer exists</option>}
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.disabled ? `${a.name} (switched off)` : a.name}
            </option>
          ))}
        </select>
      </label>
      <WatchSaveError watches={watches} userId={u.id} server={server} />
    </div>
  );
}

/** The dialog's section. Nothing when no media server is set up. */
export function WatchFields({ u, watches }: { u: User; watches: Watches }) {
  const { data, loadError, shown } = watches;
  const person = data?.people[u.id];
  if (!shown) return null;
  return (
    <section className="member-watches" aria-labelledby="member-watches">
      <h3 id="member-watches">Watches on</h3>
      {!data ? (
        loadError ? <p className="perm-muted">Their accounts couldn&apos;t be read. Try again later.</p> : <Loading label="Loading the accounts…"><Skeleton w="100%" h={44} radius={12} /></Loading>
      ) : !person ? (
        <p className="perm-muted">Reload to see their accounts.</p>
      ) : (
        <>
          {SERVERS.map((s) => {
            const accounts = data.servers[s.id];
            if (accounts === undefined) return null;
            return accounts ? (
              <AccountSelect key={s.id} u={u} server={s.id} label={s.label} accounts={accounts} person={person} watches={watches} />
            ) : (
              <p key={s.id} className="perm-muted">{s.unread} What was chosen stays as it is.</p>
            );
          })}
          <p className="perm-muted">Aerie suggests titles only from servers on which they have an account.</p>
        </>
      )}
    </section>
  );
}
