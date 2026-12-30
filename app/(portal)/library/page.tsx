import { guardPage } from "@/lib/auth/pageGuard";
import { Library } from "@/components/views/Library";
import "@/styles/library.css";

export default async function LibraryPage() {
  await guardPage("library", "read");
  return <Library />;
}
