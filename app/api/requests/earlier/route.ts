import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { getEarlier } from "@/lib/media/earlier";
import { earlierStatusOf, MAX_TITLE_FILTER } from "@/lib/media/earlierTypes";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

const whole = (value: string | null) => (value && /^\d{1,9}$/.test(value) ? Number(value) : undefined);

/**
 * Earlier requests. One's own needs `requests` read; `scope=all` is everyone's and needs `approvals`
 * read. Only there do `person` and `status` (way, ready or declined) count.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  const query = req.nextUrl.searchParams;
  const everyone = query.get("scope") === "all";
  if (!atLeast(user.levels, everyone ? "approvals" : "requests", "read")) return reply({ error: "forbidden" }, 403);
  const asked = everyone ? query.get("status") : null;
  const status = earlierStatusOf(asked);
  if (asked !== null && !status) return reply({ error: "unknown status" }, 400);
  return reply(
    await getEarlier(user, {
      everyone,
      person: everyone ? whole(query.get("person")) || undefined : undefined,
      title: query.get("title")?.slice(0, MAX_TITLE_FILTER) || undefined,
      status,
      from: whole(query.get("from")),
      removedFrom: whole(query.get("removedFrom")),
    }),
  );
}
