import { notFound } from "next/navigation";
import { ServiceViewById } from "@/components/views/Launcher";
import { getSessionUser } from "@/lib/session";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { getServiceConfigs } from "@/lib/integrations/registry";

export default async function ServicePage({
  params,
  searchParams,
}: {
  params: Promise<{ service: string }>;
  searchParams: Promise<{ at?: string }>;
}) {
  const { service } = await params;
  const { at } = await searchParams;
  const [sees, configs] = await Promise.all([getSessionUser().then(getServiceAccess), getServiceConfigs()]);
  const config = configs.find((c) => c.id === service);
  // Hidden and unknown answer alike, so the two can't be told apart.
  if (!config?.active || !sees(config)) notFound();
  return <ServiceViewById serviceId={service} deepPath={at} />;
}
