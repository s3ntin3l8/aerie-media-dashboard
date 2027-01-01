import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ServiceView } from "@/components/views/admin/service/ServiceView";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { guardAdminPage } from "../../guard";

export const metadata: Metadata = { title: "Settings: Services" };

// Session is request-scoped; never prerender the admin shell.
export const dynamic = "force-dynamic";

export default async function AdminServicePage({ params }: { params: Promise<{ id: string }> }) {
  await guardAdminPage();
  const { id } = await params;
  if (!(await getServiceConfigs()).some((s) => s.id === id)) notFound();
  return <ServiceView key={id} id={id} />;
}
