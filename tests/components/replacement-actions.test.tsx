import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const actions = vi.hoisted(() => ({ retryReplacementImport: vi.fn(), allowReplacementUpgrades: vi.fn(), restoreReplaced: vi.fn() }));
vi.mock("@/app/(portal)/library/actions", () => actions);
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ setModalOpen: () => {} }) }));

import { ReplacementActions } from "@/components/replacements/ReplacementActions";
import type { ReplacementView } from "@/lib/media/replacementTypes";

const item = (more: Partial<ReplacementView> = {}): ReplacementView => ({
  id: 3, source: "release", kind: "series", externalId: 900, title: "Harbour", season: 2, episodes: null, state: "done", reason: null, keep: true,
  oldText: "4K, Dolby Vision", newText: "4K, HDR10", oldNames: ["a.mkv"], oldSizeBytes: 58 * 1024 ** 3, newSizeBytes: 21 * 1024 ** 3,
  score: 50, oldFile: "bin", may: { retryImport: false, allowUpgrades: false, restore: true }, createdAt: "", finishedAt: null, ...more,
});

beforeEach(() => vi.clearAllMocks());

const open = () => fireEvent.click(screen.getByRole("button", { name: "Bring back the old version" }));

describe("bringing back the old version", () => {
  it("shows both versions with their sizes and does nothing until confirmed", () => {
    render(<ReplacementActions item={item()} onChanged={() => {}} />);
    open();
    const dialog = screen.getByRole("dialog", { name: "Bring back the old version" });
    expect(dialog.textContent).toContain("Harbour, Season 2");
    expect(dialog.textContent).toMatch(/Here now4K, HDR10, 21(\.0)? GB/);
    expect(dialog.textContent).toMatch(/Old version4K, Dolby Vision, 58(\.0)? GB/);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(actions.restoreReplaced).not.toHaveBeenCalled();
  });

  it("sends only the id once confirmed, and shows why it was refused", async () => {
    actions.restoreReplaced.mockResolvedValue({ ok: false, message: "The old version isn’t in the recycle bin any more." });
    const changed = vi.fn();
    render(<ReplacementActions item={item()} onChanged={changed} />);
    open();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Bring it back" })));
    expect(actions.restoreReplaced).toHaveBeenCalledExactlyOnceWith(3);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("isn’t in the recycle bin");
    expect(changed).toHaveBeenCalled();
  });

  it("isn't offered without the flag", () => {
    const { container } = render(<ReplacementActions item={item({ may: { retryImport: false, allowUpgrades: false, restore: false } })} onChanged={() => {}} />);
    expect(container.innerHTML).toBe("");
  });
});
