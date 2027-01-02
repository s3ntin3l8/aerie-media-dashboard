import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GenrePage } from "@/components/views/discover/BrowsePage";
import { guardPage } from "@/lib/auth/pageGuard";
import "@/styles/discover.css";
import "@/styles/discover-browse.css";

export const metadata: Metadata = { title: "Browse by genre" };

export default async function GenreRoute({ params }: { params: Promise<{ kind: string; id: string }> }) {
  await guardPage("requests", "read");
  const { kind, id } = await params;
  if ((kind !== "movie" && kind !== "series") || !/^\d{1,7}$/.test(id)) notFound();
  // Keyed, so that another genre starts from its first page.
  return <GenrePage key={`${kind}/${id}`} kind={kind} id={Number(id)} />;
}
