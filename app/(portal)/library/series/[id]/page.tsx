export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { guardPage } from "@/lib/auth/pageGuard";
import { TitlePage } from "@/components/views/TitlePage";
import { pageId } from "@/lib/media/titlePageId";

export const metadata: Metadata = { title: "Library" };

export default async function SeriesPage({ params }: { params: Promise<{ id: string }> }) {
  await guardPage("library", "read");
  const id = pageId((await params).id);
  if (!id) notFound();
  return <TitlePage key={`series-${id}`} kind="series" id={id} />;
}
