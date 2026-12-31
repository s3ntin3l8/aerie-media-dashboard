import { ServiceView } from "@/components/views/admin/service/ServiceView";
import { prefillFromQuery } from "@/lib/admin/serviceForm";
import { guardAdminPage } from "../../guard";

// Session is request-scoped; never prerender the admin shell.
export const dynamic = "force-dynamic";

export default async function AdminNewServicePage({ searchParams }: { searchParams: Promise<{ host?: string | string[]; tls?: string | string[] }> }) {
  await guardAdminPage();
  const prefill = prefillFromQuery(await searchParams);
  return <ServiceView key={prefill?.host ?? ""} prefill={prefill} />;
}
