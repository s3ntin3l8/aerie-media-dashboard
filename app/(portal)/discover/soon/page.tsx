import type { Metadata } from "next";
import { SoonPage } from "@/components/views/discover/BrowsePage";
import { guardPage } from "@/lib/auth/pageGuard";
import "@/styles/discover.css";
import "@/styles/discover-browse.css";

export const metadata: Metadata = { title: "Out soon" };

export default async function SoonRoute({ searchParams }: { searchParams: Promise<{ kind?: string | string[] }> }) {
  await guardPage("requests", "read");
  const { kind } = await searchParams;
  const chosen = kind === "series" ? "series" : "movie";
  return <SoonPage key={chosen} kind={chosen} />;
}
