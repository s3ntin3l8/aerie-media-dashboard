// What the GET routes of an import share (reading only, see viewerFor): who may ask, and how an upstream failure is told.
import "server-only";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { safeErrorText } from "@/lib/admin/operations";
import { logText } from "@/lib/logText";
import { sourceFromAlias } from "@/lib/sourceAlias";
import type { AppUser } from "@/lib/types";

export const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** The person, who has `downloads` write, or the answer to give instead. */
export async function importer(req: Request): Promise<{ user: AppUser } | { refused: NextResponse }> {
  const session = await auth();
  if (!session?.user) return { refused: reply({ error: "unauthorized" }, 401) };
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "downloads", "write")) return { refused: reply({ error: "forbidden" }, 403) };
  return { user };
}

/** A hidden service arrives as its alias. */
export function arrService(value: string | null): "radarr" | "sonarr" | null {
  const id = sourceFromAlias(value ?? "");
  return id === "radarr" || id === "sonarr" ? id : null;
}

/** Upstream errors carry service names and hosts: only admins get them. */
export function unavailable(user: AppUser, e: unknown) {
  console.warn(`[downloads] import: ${logText(safeErrorText(e))}`);
  return reply({ error: "unavailable", ...(user.role === "admin" ? { message: safeErrorText(e) } : {}) }, 502);
}
