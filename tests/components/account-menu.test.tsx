import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import { levelsFor } from "../levels";

vi.mock("@/components/portal/PortalProvider", () => ({
  usePortal: () => ({ role: "admin", realRole: "admin", levels: levelsFor("admin"), user: { id: "a", name: "Ada" }, theme: "dark", setModalOpen: vi.fn() }),
}));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => ({ users: [] }), useSnapshot: (pick: (s: unknown) => unknown) => pick({ users: [] }) }));

import { AccountMenu } from "@/components/portal/AccountMenu";

describe("the account menu", () => {
  it.each([false, true])("has no widget page, for an admin too (phone: %s)", (phone) => {
    render(<AccountMenu phone={phone} />);
    fireEvent.click(screen.getByRole("button", { name: /^Account/ }));
    expect(screen.getByRole("menuitem", { name: /Notifications$/ })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /Dashboard$/ })).toBeNull();
  });
});
