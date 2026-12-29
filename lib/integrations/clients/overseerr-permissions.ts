// ============================================================
// AERIE — Overseerr user permissions (server-only). Never cached: the
// number is read right before it is written and again afterwards.
// ============================================================
import "server-only";
import { IntegrationError } from "../http";
import { serviceClient } from "../serviceClient";

/** A user's permission number. Throws rather than guess: a wrong number would be written back. */
export async function overseerrPermissions(overseerrUserId: number): Promise<number> {
  const { baseUrl, apiKey, json } = await serviceClient("overseerr");
  const user = await json<{ permissions?: unknown }>(`${baseUrl}/api/v1/user/${overseerrUserId}`, {
    service: "overseerr",
    headers: { "X-Api-Key": apiKey },
  });
  const permissions = user?.permissions;
  if (typeof permissions !== "number" || !Number.isSafeInteger(permissions) || permissions < 0) {
    throw new IntegrationError("overseerr", "user has no permissions number");
  }
  return permissions;
}

/** Replace a user's permission number. */
export async function overseerrSetPermissions(overseerrUserId: number, permissions: number): Promise<void> {
  const { baseUrl, apiKey, json } = await serviceClient("overseerr");
  await json(`${baseUrl}/api/v1/user/${overseerrUserId}/settings/permissions`, {
    service: "overseerr",
    method: "POST",
    headers: { "X-Api-Key": apiKey, "Content-Type": "application/json" },
    body: { permissions },
  });
}
