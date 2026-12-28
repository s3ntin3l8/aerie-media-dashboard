import { NextRequest, NextResponse } from "next/server";
import { overseerrSearch } from "@/lib/integrations/clients";
import { getServiceSecret } from "@/lib/integrations/registry";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { discoverForMember } from "@/lib/data/discover";
import type { DiscoverItem } from "@/lib/types";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const user = await getSessionUser();
  if (!atLeast(user.levels, "requests", "read")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const q = (req.nextUrl.searchParams.get("q") || "").trim();

  const overseerrConfigured = (await getServiceSecret("overseerr")) != null;
  if (overseerrConfigured) {
    try {
      const found = await overseerrSearch(q);
      return NextResponse.json(user.role === "admin" ? found : await discoverForMember(found, user), { headers: { "Cache-Control": "no-store" } });
    } catch {
      /* upstream error → empty results */
    }
  }

  const results: DiscoverItem[] = [];
  return NextResponse.json(results, { headers: { "Cache-Control": "no-store" } });
}
