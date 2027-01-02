// ============================================================
// AERIE — what a list knew about a title it opened
// Its name and poster stand on the title page while the rest is
// read. In memory only, and only ever written by a click.
// ============================================================

export interface KnownTitle {
  name?: string;
  poster?: string;
}

// At most one entry per title clicked since the page was loaded.
const known = new Map<string, KnownTitle>();

/** `href` is the title page's address. */
export function rememberKnown(href: string, title: KnownTitle): void {
  known.set(href, title);
}

export const forgetKnown = (): void => known.clear();

export const knownTitle = (href: string): KnownTitle | undefined => known.get(href);
