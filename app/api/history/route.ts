import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { tautulliStreamHistory } from "@/lib/integrations/clients";
import { atLeast } from "@/lib/auth/sections";
import { basicHistoryItem } from "@/lib/data/scrub";

export const dynamic = "force-dynamic";

export async function GET() {
  // Real auth gate: getSessionUser() never returns null (it falls back to a guest), so it can't
  // be used as the auth signal. Check the live session first, then resolve the normalized user.
  const session = await auth();
  if (!session?.user) return new NextResponse("Unauthorized", { status: 401 });
  const user = await getSessionUser();

  // Everybody's history: only Who's watching shows it, and that needs `streams` read.
  if (!atLeast(user.levels, "streams", "read")) return new NextResponse("Forbidden", { status: 403 });

  let history = await tautulliStreamHistory();
  if (!atLeast(user.levels, "system", "write")) history = history.map(basicHistoryItem);

  return NextResponse.json({ history }, { headers: { "Cache-Control": "no-store" } });
}
