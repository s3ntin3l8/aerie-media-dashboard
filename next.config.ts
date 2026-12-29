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
};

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
  return phase === PHASE_DEVELOPMENT_SERVER && port ? demoPreview(port) : nextConfig;
}
