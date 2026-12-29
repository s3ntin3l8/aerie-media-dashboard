import "server-only";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { getWaiting } from "@/lib/requests/waiting";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** Everyone's requests waiting for a decision, for people with `approvals` read. */
export async function GET() {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await getSessionUser();
  if (!atLeast(user.levels, "approvals", "read")) return reply({ error: "forbidden" }, 403);
  return reply(await getWaiting(user));
}
