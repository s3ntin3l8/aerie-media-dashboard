import { ServiceViewById } from "@/components/views/Launcher";
import { guardService } from "@/lib/auth/pageGuard";

export default async function ServicePage({
  params,
}: {
  params: Promise<{ service: string }>;
}) {
  const { service } = await params;
  await guardService(service);
  return <ServiceViewById serviceId={service} />;
}
