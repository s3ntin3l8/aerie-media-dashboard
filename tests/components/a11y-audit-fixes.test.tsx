import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import { levelsFor } from "../levels";

// Regression tests for the 2026-10 portal UI/UX audit (docs/audit/2026-10-portal-ui-ux.md).
// Each case pins the contract of one fix so it can't silently regress.

const notFound = vi.hoisted(() => vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), notFound }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ role: "admin", levels: levelsFor("admin"), user: { id: "u1" }, setModalOpen: vi.fn() }) }));
import { Toggle } from "@/components/modals/ModalShell";
import UnknownRoute from "@/app/(portal)/[...missing]/page";

describe("Toggle — accessible name", () => {
  it("exposes its label as the button name and reflects the pressed state", () => {
    const onChange = vi.fn();
    render(<Toggle label="Plex active" on={true} onChange={onChange} />);
    const btn = screen.getByRole("button", { name: "Plex active", pressed: true });
    fireEvent.click(btn);
    expect(onChange).toHaveBeenCalledWith(false);
  });

});

describe("unknown routes", () => {
  it("fall through to notFound(), so the themed in-shell 404 renders instead of Next's stock page", () => {
    expect(() => UnknownRoute()).toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalledOnce();
  });
});

import { ModalShell } from "@/components/modals/ModalShell";

describe("ModalShell — dialog semantics", () => {
  it("is a modal dialog named by its title, and takes focus on open", () => {
    render(<ModalShell open onClose={() => {}} title="Edit service">content</ModalShell>);
    const dialog = screen.getByRole("dialog", { name: "Edit service" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement).toBe(dialog);
  });

  it("returns focus to the element that opened it when it closes", () => {
    const Host = () => {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>Open</button>
          <ModalShell open={open} onClose={() => setOpen(false)} title="T">x</ModalShell>
        </>
      );
    };
    render(<Host />);
    const trigger = screen.getByRole("button", { name: "Open" });
    trigger.focus();
    fireEvent.click(trigger);
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

describe("ModalShell — focus and autoFocus", () => {
  it("leaves focus on a child that claimed it (autoFocus) instead of stealing it", () => {
    render(
      <ModalShell open onClose={() => {}} title="Add service">
        <input aria-label="Name" autoFocus />
      </ModalShell>,
    );
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Name" }));
  });
});

describe("ModalShell — Tab trap", () => {
  const renderModal = () =>
    render(
      <>
        <button>Outside</button>
        <ModalShell open onClose={() => {}} title="T">
          <input aria-label="First" />
          <input aria-label="Second" />
        </ModalShell>
      </>,
    );

  it("wraps Tab from the last focusable element to the first", () => {
    renderModal();
    // The header's close button is the first focusable; the second input is the last.
    const last = screen.getByRole("textbox", { name: "Second" });
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByTitle("Close (esc)"));
  });

  it("leaves Tab alone away from the ends, and ignores other keys", () => {
    renderModal();
    const first = screen.getByRole("textbox", { name: "First" });
    first.focus();
    // fireEvent returns false when the handler called preventDefault.
    expect(fireEvent.keyDown(first, { key: "Tab" })).toBe(true);
    expect(fireEvent.keyDown(first, { key: "a" })).toBe(true);
    expect(document.activeElement).toBe(first);
  });

  it("pulls focus back in when Tab is pressed while focus is outside the dialog", () => {
    renderModal();
    const outside = screen.getByRole("button", { name: "Outside" });
    outside.focus();
    expect(fireEvent.keyDown(outside, { key: "Tab" })).toBe(false);
    expect(document.activeElement).toBe(screen.getByTitle("Close (esc)"));
    outside.focus();
    fireEvent.keyDown(outside, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Second" }));
  });

  it("wraps Shift+Tab from the dialog or its first element to the last", () => {
    renderModal();
    const dialog = screen.getByRole("dialog");
    expect(document.activeElement).toBe(dialog);
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Second" }));
  });
});
