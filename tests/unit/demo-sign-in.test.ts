// A demo preview's one-click sign-in: when the helper says yes, what the real action does, and
// what the login page renders.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const oidc = vi.hoisted(() => ({ configured: false }));
vi.mock("@/lib/env", () => ({
  env: { oidcProviderName: "SSO", oidcProviderIcon: "shield" },
  get authConfigured() {
    return oidc.configured;
  },
}));
vi.mock("next-auth", () => ({ AuthError: class AuthError extends Error {} }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/auth", () => ({ signIn: vi.fn() }));
const registry = vi.hoisted(() => ({ createLocalAdmin: vi.fn(), localAdminExists: vi.fn(async () => true) }));
vi.mock("@/lib/integrations/registry", () => registry);

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { renderToStaticMarkup } from "react-dom/server";
import { signIn } from "@/auth";
import { signInToDemo } from "@/app/login/actions";
import LoginPage from "@/app/login/page";
import { demoPreviewLogin } from "@/lib/auth/demoPreview";

const LOGINS = {
  admin: { email: "demo@aerie.invalid", password: "admin-throwaway" }, // pragma: allowlist secret
  friend: { email: "friend@aerie.invalid", password: "friend-throwaway" }, // pragma: allowlist secret
};
const run = (account?: string) => {
  const form = new FormData();
  if (account !== undefined) form.set("account", account);
  return signInToDemo({}, form);
};

beforeEach(() => {
  vi.clearAllMocks();
  oidc.configured = false;
  registry.localAdminExists.mockResolvedValue(true);
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("AERIE_DEMO_PREVIEW", "4000");
  vi.stubEnv("AERIE_DEMO_ADMIN_EMAIL", LOGINS.admin.email);
  vi.stubEnv("AERIE_DEMO_ADMIN_PASSWORD", LOGINS.admin.password);
  vi.stubEnv("AERIE_DEMO_FRIEND_EMAIL", LOGINS.friend.email);
  vi.stubEnv("AERIE_DEMO_FRIEND_PASSWORD", LOGINS.friend.password);
});
afterEach(() => vi.unstubAllEnvs());

describe("demoPreviewLogin", () => {
  it.each(["admin", "friend"] as const)("gives the %s login in a preview", (account) => {
    expect(demoPreviewLogin(account)).toEqual(LOGINS[account]);
  });

  it.each(["production", "test"])("says no under NODE_ENV=%s", (nodeEnv) => {
    vi.stubEnv("NODE_ENV", nodeEnv);
    expect(demoPreviewLogin("admin")).toBeNull();
  });

  it("says no outside a preview", () => {
    vi.stubEnv("AERIE_DEMO_PREVIEW", "");
    expect(demoPreviewLogin("admin")).toBeNull();
  });

  it("says no when OIDC is configured", () => {
    oidc.configured = true;
    expect(demoPreviewLogin("admin")).toBeNull();
  });

  it.each(["EMAIL", "PASSWORD"])("says no for the account whose %s is missing, not for the other", (part) => {
    vi.stubEnv(`AERIE_DEMO_FRIEND_${part}`, "");
    expect(demoPreviewLogin("friend")).toBeNull();
    expect(demoPreviewLogin("admin")).toEqual(LOGINS.admin);
  });

  it("knows no other account", () => {
    for (const other of ["root", "", "toString", null, undefined]) expect(demoPreviewLogin(other)).toBeNull();
  });
});

describe("signInToDemo", () => {
  it.each(["admin", "friend"] as const)("signs in as %s and redirects to a relative path", async (account) => {
    const answer = await run(account);
    expect(signIn).toHaveBeenCalledWith("credentials", { ...LOGINS[account], redirect: false });
    expect(redirect).toHaveBeenCalledWith("/");
    expect(answer).toBeUndefined(); // redirect() is mocked; the real one throws
  });

  it.each(["root", undefined])("refuses the account %j", async (account) => {
    expect(await run(account)).toEqual({ error: "This demo sign-in is not available." });
    expect(signIn).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("refuses under NODE_ENV=production with every variable set", async () => {
    vi.stubEnv("NODE_ENV", "production");
    for (const account of ["admin", "friend"]) expect((await run(account)).error).toBeTruthy();
    expect(signIn).not.toHaveBeenCalled();
  });

  it("answers a failed sign-in without the password", async () => {
    vi.mocked(signIn).mockRejectedValueOnce(new AuthError());
    expect(await run("admin")).toEqual({ error: "Invalid email or password." });
    expect(redirect).not.toHaveBeenCalled();
  });
});

describe("login page", () => {
  const render = async () => {
    const page = await LoginPage();
    return { props: JSON.stringify(page.props), html: renderToStaticMarkup(page) };
  };
  const secrets = /throwaway|aerie\.invalid/;

  it("offers both accounts above the normal form, and hands the view no login", async () => {
    const { props, html } = await render();
    const order = [/Continue as (<!-- -->)?admin/, /Continue as (<!-- -->)?friend/, /name="password"/].map((t) => html.search(t));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(props).not.toMatch(secrets);
    expect(html).not.toMatch(secrets);
  });

  it("shows no buttons outside a preview", async () => {
    vi.stubEnv("AERIE_DEMO_PREVIEW", "");
    const { html } = await render();
    expect(html).not.toContain("Continue as");
    expect(html).toContain('name="password"');
  });

  it("shows no buttons on the first-run setup form", async () => {
    registry.localAdminExists.mockResolvedValue(false);
    const { html } = await render();
    expect(html).not.toContain("Continue as");
    expect(html).toContain("Create admin account");
  });
});
