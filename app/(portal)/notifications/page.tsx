// A person's own notification settings — one view for desktop and phone.
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Notifications } from "@/components/views/Notifications";
import { env } from "@/lib/env";
import { allowedKinds } from "@/lib/notifications/devices";
import { getSessionUser } from "@/lib/session";
import "@/styles/notifications.css";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  // Everyone signed in: no section opens or closes it.
  const user = await getSessionUser();
  if (user.id === "anon") notFound();
  return <Notifications kinds={allowedKinds(user.levels)} off={env.pushOff} />;
}
