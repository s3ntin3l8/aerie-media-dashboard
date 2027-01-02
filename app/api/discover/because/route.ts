import { answer, browse, titlesFor } from "@/lib/data/browse";
import { searchAnswers } from "@/lib/data/search";
import { atLeast } from "@/lib/auth/sections";
import { because } from "@/lib/media/because";

export const dynamic = "force-dynamic";

/**
 * Titles that go with what the person themselves finished last (`requests` and `library` read).
 * A list with one row, or empty when there is none.
 */
export async function GET(request: Request) {
  return browse(request, async (viewer) => {
    if (!atLeast(viewer.levels, "library", "read")) return answer({ error: "forbidden" }, 403);
    const found = await because(viewer);
    if (!found) return answer([]);
    const items = await searchAnswers(found.items, { requests: true, library: true });
    return answer([{ title: found.title, items: await titlesFor(items, viewer) }]);
  });
}
