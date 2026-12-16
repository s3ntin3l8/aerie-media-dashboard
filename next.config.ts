import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image.
  output: "standalone",
  // Stop `next dev` from writing managed blocks into AGENTS.md: the repo has no committed one (agent
  // instructions live in CLAUDE.md), so the untracked file dirties the tree and visual-kit then does not cache
  // main's render (#337). Each switch drops one block; the second also turns off Next's upgrade reminders.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
