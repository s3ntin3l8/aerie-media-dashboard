import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Idiomatic effects (mount-time localStorage restore, reset-state-on-prop-
    // change, interval tick) trip this strict React-Compiler heuristic; they are
    // intentional here, so surface as warnings rather than build-blocking errors.
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "drizzle/**",
    "data/**",
    // Local agent state — may contain git worktrees with full repo copies and
    // built .next output, which would otherwise be linted as false errors.
    ".claude/**",
    // Developer worktrees (`.wt/<name>/`, gitignored): flat-config ignores are
    // relative to the repo root, so without this every worktree copy and its
    // built .next is linted when ESLint runs from the main checkout.
    ".wt/**",
  ]),
]);

export default eslintConfig;
