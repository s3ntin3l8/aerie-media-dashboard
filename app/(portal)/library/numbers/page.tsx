export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { guardPage } from "@/lib/auth/pageGuard";
import { LibraryNumbers } from "@/components/views/LibraryNumbers";

export const metadata: Metadata = { title: "Library in numbers" };

export default async function LibraryNumbersPage() {
  await guardPage("library", "read");
  return <LibraryNumbers />;
}
