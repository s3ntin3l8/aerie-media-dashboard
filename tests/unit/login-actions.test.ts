import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth/serviceAccess", () => ({ getServiceAccess: vi.fn(async () => () => true) }));
vi.mock("next-auth", () => ({ AuthError: class AuthError extends Error {} }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/auth", () => ({ signIn: vi.fn(), signOut: vi.fn() }));
vi.mock("@/lib/env", () => ({ authConfigured: false }));
vi.mock("@/lib/integrations/registry", () => ({
  createLocalAdmin: vi.fn(async () => true), localAdminExists: vi.fn(async () => false),
  setFavorites: vi.fn(), setDashboards: vi.fn(), getFavorites: vi.fn(async () => []), getServiceConfigs: vi.fn(async () => []),
}));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));

import { AuthError } from "next-auth";
import { signIn, signOut } from "@/auth";
import { redirect } from "next/navigation";
import { createLocalAdmin, localAdminExists, setFavorites, setDashboards } from "@/lib/integrations/registry";
import { getSessionUser } from "@/lib/session";
import { signInWithPassword, createInitialAdmin } from "@/app/login/actions";
import { signOutAction, setFavoritesAction, setDashboardsAction } from "@/app/(portal)/actions";

const fd = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
beforeEach(() => { vi.clearAllMocks(); vi.mocked(localAdminExists).mockResolvedValue(false); });

describe("signInWithPassword", () => {
  it("requires both fields", async () => {
    expect(await signInWithPassword({}, fd({ email: "" }))).toEqual({ error: "Enter your email and password." });
  });
  it("maps an AuthError to an invalid-credentials message", async () => {
    vi.mocked(signIn).mockRejectedValue(new AuthError());
    expect(await signInWithPassword({}, fd({ email: "a@x", password: "pw" }))).toEqual({ error: "Invalid email or password." });
    expect(redirect).not.toHaveBeenCalled();
  });
  it("redirects to a relative path itself once sign-in resolves", async () => {
    vi.mocked(signIn).mockResolvedValue(undefined as never);
    await signInWithPassword({}, fd({ email: "a@x", password: "pw" }));
    // Not signIn's redirect: that one carries the Host header's address, which a proxy rewrites.
    expect(signIn).toHaveBeenCalledWith("credentials", { email: "a@x", password: "pw", redirect: false });
    expect(redirect).toHaveBeenCalledWith("/");
  });
});

describe("createInitialAdmin", () => {
  it("refuses when an admin already exists", async () => {
    vi.mocked(localAdminExists).mockResolvedValue(true);
    expect(await createInitialAdmin({}, fd({}))).toEqual({ error: "An admin account already exists." });
  });
  it("validates input before creating", async () => {
    const r = await createInitialAdmin({}, fd({ name: "", email: "bad", password: "x", confirm: "y" }));
    expect(r.error).toBeTruthy();
    expect(createLocalAdmin).not.toHaveBeenCalled();
  });
  it("creates the admin and signs in on valid input", async () => {
    vi.mocked(signIn).mockResolvedValue(undefined as never);
    const r = await createInitialAdmin({}, fd({ name: "Ada Lovelace", email: "ada@example.com", password: "longpassword1", confirm: "longpassword1" }));
    expect(r).toBeUndefined(); // redirect() is mocked; the real one throws
    expect(redirect).toHaveBeenCalledWith("/");
    expect(createLocalAdmin).toHaveBeenCalledWith({ name: "Ada Lovelace", email: "ada@example.com", password: "longpassword1" });
  });

  it("returns error when createLocalAdmin reports a conflict (race condition)", async () => {
    vi.mocked(createLocalAdmin).mockResolvedValue(false);
    const r = await createInitialAdmin({}, fd({ name: "Ada", email: "ada@x.com", password: "longpassword1", confirm: "longpassword1" }));
    expect(r.error).toBe("An admin account already exists.");
  });
});

describe("portal actions", () => {
  it("signOutAction signs out, then redirects to the relative /login", async () => {
    await signOutAction();
    expect(signOut).toHaveBeenCalledWith({ redirect: false });
    expect(redirect).toHaveBeenCalledWith("/login");
  });
  it("setFavoritesAction skips the anon guest", async () => {
    vi.mocked(getSessionUser).mockResolvedValue({ id: "anon" } as never);
    await setFavoritesAction(["x"]);
    expect(setFavorites).not.toHaveBeenCalled();
  });
  it("setFavoritesAction persists for a real user", async () => {
    vi.mocked(getSessionUser).mockResolvedValue({ id: "u1" } as never);
    await setFavoritesAction(["radarr"]);
    expect(setFavorites).toHaveBeenCalledWith("u1", ["radarr"]);
  });
  it("setDashboardsAction stores nothing for someone who isn't an admin", async () => {
    vi.mocked(getSessionUser).mockResolvedValue({ id: "u1", role: "user" } as never);
    await setDashboardsAction({ admin: [] } as never);
    expect(setDashboards).not.toHaveBeenCalled();
  });
  it("setDashboardsAction persists for an admin", async () => {
    vi.mocked(getSessionUser).mockResolvedValue({ id: "u1", role: "admin" } as never);
    await setDashboardsAction({ admin: [] } as never);
    expect(setDashboards).toHaveBeenCalledWith("u1", { admin: [] });
  });
});
