// The service worker's address. It carries the build, so that a new version installs a new worker;
// without one (`next dev`) the worker stores nothing.
export function swUrl(): string {
  const build = process.env.NEXT_PUBLIC_AERIE_BUILD;
  return build ? `/sw.js?v=${encodeURIComponent(build)}` : "/sw.js";
}
