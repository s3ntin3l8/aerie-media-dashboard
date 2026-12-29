// ============================================================
// AERIE — whether a person's requests need an OK (shared by server and client)
// Overseerr keeps every permission of a user in one number. Only the three
// auto-approve bits below are ever changed here.
// ============================================================

/** Bits of Overseerr's `server/lib/permissions.ts` (Seerr uses the same values). */
export const PERMISSION = { admin: 2, manageRequests: 16, autoApprove: 128, autoApproveMovie: 256, autoApproveTv: 512 } as const;

export type ApprovalKind = "movies" | "series";
export interface ApprovalChoices {
  movies: boolean;
  series: boolean;
}

/** Why Overseerr approves someone's requests whatever the three bits say. */
export type AlwaysReason = "owner" | "admin" | "manager";

export type ApprovalState =
  | ({ status: "choice" } & ApprovalChoices)
  | { status: "always"; reason: AlwaysReason }
  | { status: "unlinked" }
  | { status: "unreadable" };

export type ApprovalRead = { ok: true; people: Record<string, ApprovalState> } | { ok: false; error: string };
export type ApprovalSave = { ok: true; state: ApprovalState } | { ok: false; error: string };

/** Overseerr lets nobody change the permissions of its first user. */
export const OVERSEERR_OWNER_ID = 1;

// Arithmetic, not `|` and `&~`: those cut the number to 32 bits and would drop any higher permission.
const has = (permissions: number, bit: number) => (permissions & bit) !== 0;
const set = (permissions: number, bit: number, on: boolean) => (has(permissions, bit) === on ? permissions : permissions + (on ? bit : -bit));

export function approvalChoices(permissions: number): ApprovalChoices {
  const both = has(permissions, PERMISSION.autoApprove);
  return { movies: both || has(permissions, PERMISSION.autoApproveMovie), series: both || has(permissions, PERMISSION.autoApproveTv) };
}

export function alwaysApproved(overseerrUserId: number, permissions: number): AlwaysReason | null {
  if (overseerrUserId === OVERSEERR_OWNER_ID) return "owner";
  if (has(permissions, PERMISSION.admin)) return "admin";
  // Overseerr also approves the requests of anyone who may manage requests.
  return has(permissions, PERMISSION.manageRequests) ? "manager" : null;
}

export function approvalState(overseerrUserId: number, permissions: number): ApprovalState {
  const reason = alwaysApproved(overseerrUserId, permissions);
  return reason ? { status: "always", reason } : { status: "choice", ...approvalChoices(permissions) };
}

/** `permissions` with one kind switched. Every other bit is returned as it was. */
export function withApproval(permissions: number, kind: ApprovalKind, on: boolean): number {
  if (approvalChoices(permissions)[kind] === on) return permissions;
  const [own, other] =
    kind === "movies" ? [PERMISSION.autoApproveMovie, PERMISSION.autoApproveTv] : [PERMISSION.autoApproveTv, PERMISSION.autoApproveMovie];
  // The combined bit counts as both kinds, so switching one off leaves the other one's own bit.
  if (!on && has(permissions, PERMISSION.autoApprove)) {
    return set(set(set(permissions, PERMISSION.autoApprove, false), own, false), other, true);
  }
  return set(permissions, own, on);
}
