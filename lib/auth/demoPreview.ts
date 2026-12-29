// ============================================================
// AERIE — one-click sign-in of the demo's branch preview (server-only)
// `scripts/demo/instance.mjs --preview` hands its two throwaway logins to
// `next dev` through the environment. The one place that decides whether the
// login page may offer them: the page and the action both ask here.
// ============================================================
import "server-only";
import { authConfigured } from "@/lib/env";

export const DEMO_ACCOUNTS = ["admin", "friend"] as const;
export type DemoAccount = (typeof DEMO_ACCOUNTS)[number];

/**
 * The login of `account`, or null unless this is a preview's development server without OIDC that
 * was given that login. Never send the result to the browser.
 */
export function demoPreviewLogin(account: unknown): { email: string; password: string } | null {
  if (process.env.NODE_ENV !== "development" || !process.env.AERIE_DEMO_PREVIEW || authConfigured) return null;
  let email: string | undefined;
  let password: string | undefined;
  if (account === "admin") {
    email = process.env.AERIE_DEMO_ADMIN_EMAIL;
    password = process.env.AERIE_DEMO_ADMIN_PASSWORD;
  } else if (account === "friend") {
    email = process.env.AERIE_DEMO_FRIEND_EMAIL;
    password = process.env.AERIE_DEMO_FRIEND_PASSWORD;
  }
  return email && password ? { email, password } : null;
}
