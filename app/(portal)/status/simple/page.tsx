import type { Metadata } from "next";
import { guardPage } from "@/lib/auth/pageGuard";
import { statusFor } from "@/lib/data/simpleStatus";
import { SimpleStatusPage } from "@/components/views/SimpleStatusPage";

export const metadata: Metadata = { title: "Status" };

/** The plain answers as a page. Admins get the friend's view here. */
export default async function Page() {
  const user = await guardPage("system", "read");
  return <SimpleStatusPage initial={await statusFor(user, true)} />;
}
