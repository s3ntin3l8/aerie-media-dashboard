import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image.
  output: "standalone",
  // Stop `next dev` from writing managed blocks into AGENTS.md: the repo has no committed one (agent
  // instructions live in CLAUDE.md), so the untracked file dirties the tree and visual-kit then does not cache
  // main's render (#337). Each switch drops one block; the second also turns off Next's upgrade reminders.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // The old widget page is gone: bookmarks lead to Discover.
  redirects: async () => [{ source: "/dashboard", destination: "/", permanent: true }],
  // The browser must see a new service worker at once.
  headers: async () => [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] }],
};

/**
 * Names this build for the service worker's cache (lib/offline/swUrl.ts). Kept in the environment so
 * that the build's worker processes, which load this file again, agree. Not set in `next dev`, where
 * stored files would break reloading.
 */
function buildConfig(): NextConfig {
  process.env.AERIE_BUILD_ID ||= Date.now().toString(36);
  return { ...nextConfig, env: { NEXT_PUBLIC_AERIE_BUILD: process.env.AERIE_BUILD_ID } };
}

/**
 * The demo's branch preview (`scripts/demo/instance.mjs --preview`) is reached through a proxy under a
 * host name that isn't known in advance. That relaxes both of Next's origin checks, for any dotted host
 * name: the one on dev-server assets (and the hot-reload WebSocket) and the one on server actions. Only
 * ever in `next dev` with the demo's variable set, never in a build; the preview holds invented data only.
 */
function demoPreview(port: string): NextConfig {
  const anyHost = ["**.*"];
  const distDir = `.next/demo-${port}`;
  return {
    ...nextConfig,
    distDir,
    typescript: { tsconfigPath: `${distDir}.tsconfig.json` },
    allowedDevOrigins: anyHost,
    experimental: { ...nextConfig.experimental, serverActions: { allowedOrigins: anyHost } },
  };
}

export default function config(phase: string): NextConfig {
  const port = process.env.AERIE_DEMO_PREVIEW;
  if (phase !== PHASE_DEVELOPMENT_SERVER) return buildConfig();
  return port ? demoPreview(port) : nextConfig;
}
