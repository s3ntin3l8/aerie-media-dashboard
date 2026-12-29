/** The id in a title page's address, or undefined when it isn't one. */
export const pageId = (raw: string): number | undefined => (/^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : undefined);
