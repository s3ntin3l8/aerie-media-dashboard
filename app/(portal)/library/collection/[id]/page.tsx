export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { guardPage } from "@/lib/auth/pageGuard";
import { Collection } from "@/components/views/Collection";
import { pageId } from "@/lib/media/titlePageId";

export const metadata: Metadata = { title: "Library" };

export default async function CollectionPage({ params }: { params: Promise<{ id: string }> }) {
  await guardPage("library", "read");
  const id = pageId((await params).id);
  if (!id) notFound();
  return <Collection key={id} id={id} />;
}
