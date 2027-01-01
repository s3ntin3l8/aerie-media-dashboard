import type { Metadata } from "next";
import { guardPage } from "@/lib/auth/pageGuard";
import { Library } from "@/components/views/Library";
import "@/styles/library.css";

export const metadata: Metadata = { title: "Library" };

export default async function LibraryPage() {
  await guardPage("library", "read");
  return <Library />;
}
