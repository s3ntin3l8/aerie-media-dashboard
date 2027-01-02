import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { atLeast } from "@/lib/auth/sections";
import { statusFor } from "@/lib/data/simpleStatus";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "private, no-store" };

/** The four plain answers (`system` read). `?as=friend` shows an admin what a friend gets
 *  (statusFor); whether they may ask follows their own level, as /status/simple always shows admins that view. */
export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const user = await getSessionUser();
  if (!atLeast(user.levels, "system", "read")) return NextResponse.json({ error: "forbidden" }, { status: 403, headers: noStore });

  const asFriend = new URL(request.url).searchParams.get("as") === "friend";
  return NextResponse.json(await statusFor(user, asFriend), { headers: noStore });
}
