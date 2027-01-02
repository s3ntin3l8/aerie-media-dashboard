import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { viewerFor } from "@/lib/auth/previewViewer";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { getSpaceByPerson } from "@/lib/media/spaceByPerson";
import { PERSON_KEY } from "@/lib/media/spaceTypes";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** Space per person, and with `?person=` that person's titles. Needs `library` write and `approvals` read. */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await viewerFor(req, await getSessionUser());
  if (!atLeast(user.levels, "library", "write") || !atLeast(user.levels, "approvals", "read")) return reply({ error: "forbidden" }, 403);

  const person = req.nextUrl.searchParams.get("person") ?? undefined;
  if (person !== undefined && !PERSON_KEY.test(person)) return reply({ error: "invalid query" }, 400);
  return reply(await getSpaceByPerson(user, person));
}
