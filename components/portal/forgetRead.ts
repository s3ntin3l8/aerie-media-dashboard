// ============================================================
// AERIE — what outlives a page in the browser's memory
// Called when an admin switches "preview as a member": what was read
// for one view must not show up in the other. The page's own state goes
// with the page (MobileShell). A new module that keeps something read
// beyond its page belongs in here.
// ============================================================
import { forgetPlace } from "@/components/library/memory";
import { forgetSearches } from "@/components/space/useReleaseSearches";
import { forgetKnown } from "@/components/title/known";

export function forgetRead(): void {
  forgetPlace();
  forgetKnown();
  forgetSearches();
}
