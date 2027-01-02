// ============================================================
// AERIE — with which accounts a person watches (shared by server and client)
// ============================================================
import type { WatchServer } from "@/lib/data/streamOwners";

export type { WatchServer };

export interface ServerAccount {
  id: string;
  /** Never an e-mail address. */
  name: string;
  /** Switched off on the server. */
  disabled: boolean;
}

export interface PersonAccounts {
  /** The account chosen by hand on each server, `null` without one. */
  plex: string | null;
  jellyfin: string | null;
  /** The name of the Plex account the e-mail address would find if none were chosen, also while one is; `null` if there is none or it couldn't be read. */
  plexByEmail: string | null;
}

export interface WatchAccounts {
  /** A server that isn't set up is missing; `null` is one whose accounts couldn't be read. */
  servers: Partial<Record<WatchServer, ServerAccount[] | null>>;
  /** By Aerie's user id. */
  people: Record<string, PersonAccounts>;
}

/** What is left out stays as it is; `null` goes back to "no account chosen". */
export interface WatchAccountsChange {
  userId: string;
  plex?: string | null;
  jellyfin?: string | null;
}

export type WatchAccountsSave = { ok: true } | { ok: false; error: string };
