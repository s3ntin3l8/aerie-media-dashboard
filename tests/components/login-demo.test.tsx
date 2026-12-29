// The demo preview's buttons on the login view (the page's side is in tests/unit/demo-sign-in.test.ts).
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LoginState } from "@/app/login/actions";
import { Login } from "@/components/views/Login";

const signInToDemo = vi.fn(async (_prev: LoginState, _fd: FormData): Promise<LoginState> => ({}));
const other = vi.fn(async (): Promise<LoginState> => ({}));

const view = () => (
  <Login
    mode="credentials"
    providerName="SSO"
    providerIcon="shield"
    signInWithPassword={other}
    createInitialAdmin={other}
    demoAccounts={["admin", "friend"]}
    signInToDemo={signInToDemo}
  />
);

beforeEach(() => vi.clearAllMocks());

describe("Login — demo preview", () => {
  it.each(["admin", "friend"])("sends only which account on a click on %s", async (account) => {
    render(view());
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`Continue as ${account}`) }));

    await waitFor(() => expect(signInToDemo).toHaveBeenCalled());
    expect([...signInToDemo.mock.calls[0][1].entries()]).toEqual([["account", account]]);
    expect(other).not.toHaveBeenCalled();
  });

  it("shows why a sign-in failed", async () => {
    signInToDemo.mockResolvedValueOnce({ error: "Invalid email or password." });
    render(view());
    fireEvent.click(screen.getByRole("button", { name: /Continue as friend/ }));

    expect(await screen.findByText("Invalid email or password.")).toBeInTheDocument();
  });
});
