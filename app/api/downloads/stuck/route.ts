import "server-only";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { getDownloads } from "@/lib/media/downloads";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** How many downloads are stuck, for the number on the navigation: nothing else about them. */
export async function GET() {
  const session = await auth();
  if (!session?.user) return reply({ error: "unauthorized" }, 401);
  const user = await getSessionUser();
  if (!atLeast(user.levels, "downloads", "read")) return reply({ error: "forbidden" }, 403);
  const { items } = await getDownloads();
  return reply({ stuck: items.filter((i) => i.state === "attention").length });
}
