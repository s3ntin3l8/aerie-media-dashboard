/**
 * What `instance.mjs --preview` does differently: the port comes from the caller (`PORT`), and `next
 * dev` gets a build directory of its own, so several previews (and a `make demo`) run side by side,
 * even in one checkout: Next allows one dev server per build directory.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

/** `PORT`, validated. */
export function previewPort(value) {
  const port = Number(value);
  if (!value || !Number.isInteger(port) || port < 1 || port > 65_535)
    throw new Error(
      `--preview needs PORT, the port to listen on (1-65535), got ${value ? `"${value}"` : "nothing"}. ` +
        "Example: PORT=4000 node scripts/demo/instance.mjs --preview",
    );
  return String(port);
}

/** The build directory of the preview on `port`, relative to the repo root (see next.config.ts). */
export const previewDistDir = (port) => path.join(".next", `demo-${port}`);

/** The preview's tsconfig: beside the build directory, since Turbopack can't read one inside it. */
export const previewTsconfig = (port) => `${previewDistDir(port)}.tsconfig.json`;

/**
 * Next adds its build directory's types to the tsconfig it reads. This gives it a throwaway one to
 * edit, so the tracked tsconfig.json stays clean. Returns what to delete on stop (absolute paths).
 */
export async function preparePreviewDist(repoRoot, port) {
  const dist = path.join(repoRoot, previewDistDir(port));
  const tsconfig = path.join(repoRoot, previewTsconfig(port));
  await mkdir(path.dirname(tsconfig), { recursive: true });
  await writeFile(tsconfig, `${JSON.stringify({ extends: "../tsconfig.json" })}\n`);
  return [dist, tsconfig];
}
