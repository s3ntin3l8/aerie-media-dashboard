import { guardPage } from "@/lib/auth/pageGuard";
import { getSessionUser } from "@/lib/session";
import { statusFor } from "@/lib/data/simpleStatus";
import { SimpleStatusPage } from "@/components/views/SimpleStatusPage";

/** The plain answers as a page. Admins get the friend's view here. */
export default async function Page() {
  await guardPage("system", "read");
  return <SimpleStatusPage initial={await statusFor(await getSessionUser(), true)} />;
}
