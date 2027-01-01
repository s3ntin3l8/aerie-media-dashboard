// The form of a browser tab's title. Client-safe: app/layout.tsx uses it for the server's
// titles and components/hooks/usePageTitle.ts for the names only the browser learns.
export const SITE_TITLE = "AERIE";
export const TITLE_TEMPLATE = `%s · ${SITE_TITLE}`;

export const pageTitle = (name: string) => TITLE_TEMPLATE.replace("%s", () => name);
