"use client";
import { useLayoutEffect } from "react";
import { pageTitle } from "@/lib/pageTitle";

/**
 * Names the tab once the page knows what it shows; without a name the server's plain title
 * stays. Pass only what the page itself shows this person.
 */
export function usePageTitle(name: string | undefined) {
  // A layout effect, so it lets go in the same commit that brings the next page's title.
  useLayoutEffect(() => {
    if (!name) return;
    const wanted = pageTitle(name);
    // The title this one covers: the newest that anyone else wrote.
    let covered: string | null = null;
    const apply = () => {
      // Writing before the server's tag is there would add a second one that hides it.
      if (!document.head.querySelector("title") || document.title === wanted) return;
      covered = document.title;
      document.title = wanted;
    };
    apply();
    // Next writes its own title again after a refresh, and may stream it in late.
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => {
      observer.disconnect();
      if (covered !== null && document.title === wanted) document.title = covered;
    };
  }, [name]);
}
