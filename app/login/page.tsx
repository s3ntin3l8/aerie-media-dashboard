import type { Metadata } from "next";
import { Login } from "@/components/views/Login";
import { SignedOutCleanup } from "@/components/offline/SignedOutCleanup";
import { signIn } from "@/auth";
import { authConfigured, env } from "@/lib/env";
import { localAdminExists } from "@/lib/integrations/registry";
import { DEMO_ACCOUNTS, demoPreviewLogin } from "@/lib/auth/demoPreview";
import { signInWithPassword, createInitialAdmin, signInToDemo } from "./actions";

export const metadata: Metadata = { title: "Sign in" };

// Auth config is runtime-only; never prerender this page with build-time env baked in.
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const mode: "oidc" | "credentials" | "setup" = authConfigured ? "oidc" : (await localAdminExists()) ? "credentials" : "setup";

  // A demo preview's buttons. Only the account names go to the browser, never a login. Not on the
  // setup form: no account exists yet, and the demo's own harness submits that form's button.
  const demoAccounts = mode === "credentials" ? DEMO_ACCOUNTS.filter((account) => demoPreviewLogin(account)) : [];

  async function oidcSignIn() {
    "use server";
    await signIn(env.oidcProviderId, { redirectTo: "/" });
  }

  return (
    <>
      <SignedOutCleanup />
      <Login
        mode={mode}
        providerName={env.oidcProviderName}
        providerIcon={env.oidcProviderIcon}
        oidcSignIn={mode === "oidc" ? oidcSignIn : undefined}
        signInWithPassword={signInWithPassword}
        createInitialAdmin={createInitialAdmin}
        demoAccounts={demoAccounts}
        signInToDemo={demoAccounts.length > 0 ? signInToDemo : undefined}
      />
    </>
  );
}
