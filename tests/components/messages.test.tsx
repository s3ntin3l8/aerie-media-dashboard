import { useEffect } from "react";
import { act, fireEvent, render as renderBare, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTION_MS, clearMessages, OK_MS, useMessage, type Message } from "@/components/portal/MessageProvider";
import { ModalShell } from "@/components/modals/ModalShell";
import { okRegion, render } from "../messages";

vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ setModalOpen: () => {} }) }));

const sender = {} as ReturnType<typeof useMessage>;
function Sender() {
  const api = useMessage();
  useEffect(() => void Object.assign(sender, api), [api]);
  return null;
}

const ok = (text: string, action?: Message["action"]) => act(() => sender.show({ text, tone: "ok", action }));
const fail = (text: string) => act(() => sender.show({ text, tone: "failed" }));
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const cards = () => [...document.querySelectorAll<HTMLElement>(".aerie-messages > li")];
const texts = () => cards().map((c) => c.querySelector(".aerie-message-text")!.textContent);
const card = (text: string) => cards().find((c) => c.textContent!.includes(text))!;

beforeEach(() => {
  vi.useFakeTimers();
  render(<Sender />);
});
afterEach(() => vi.useRealTimers());

describe("how long a message stays", () => {
  it("ends an `ok` one after its time and keeps a `failed` one", () => {
    ok("Saved.");
    fail("Not saved.");
    pass(OK_MS - 1);
    expect(texts()).toEqual(["Saved.", "Not saved."]);
    pass(1);
    expect(texts()).toEqual(["Not saved."]);
    pass(60 * 60_000);
    expect(texts()).toEqual(["Not saved."]);
  });

  it("gives one with an action longer", () => {
    ok("Hidden.", { label: "Undo", run: () => {} });
    pass(ACTION_MS - 1);
    expect(texts()).toEqual(["Hidden."]);
    pass(1);
    expect(texts()).toEqual([]);
  });

  it.each([
    ["pointer", (el: Element) => fireEvent.pointerEnter(el), (el: Element) => fireEvent.pointerLeave(el)],
    ["focus", (el: Element) => fireEvent.focus(el), (el: Element) => fireEvent.blur(el)],
  ])("stands still while the %s is on it", (_name, on, off) => {
    ok("Saved.");
    pass(OK_MS - 1000);
    on(card("Saved."));
    pass(OK_MS * 3);
    expect(texts()).toEqual(["Saved."]);
    off(card("Saved."));
    pass(999);
    expect(texts()).toEqual(["Saved."]);
    pass(1);
    expect(texts()).toEqual([]);
  });

  it("stays held while the focus moves between its buttons", () => {
    ok("Hidden.", { label: "Undo", run: () => {} });
    const [undo, close] = within(card("Hidden.")).getAllByRole("button");
    act(() => undo.focus());
    act(() => close.focus());
    pass(ACTION_MS * 2);
    expect(texts()).toEqual(["Hidden."]);
  });

  it("can always be closed, and leaves no timer behind", () => {
    fail("Not saved.");
    ok("Saved.");
    for (const c of cards()) fireEvent.click(within(c).getByRole("button", { name: "Close" }));
    expect(texts()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ends them all when signing out", () => {
    fail("Not saved.");
    act(() => clearMessages());
    expect(texts()).toEqual([]);
  });
});

describe("several messages", () => {
  it("stacks three, and a fourth removes the oldest `ok` one first", () => {
    fail("one");
    ok("two");
    ok("three");
    fail("four");
    expect(texts()).toEqual(["one", "three", "four"]);
    fail("five");
    expect(texts()).toEqual(["one", "four", "five"]);
    ok("six");
    expect(texts()).toEqual(["four", "five", "six"]);
  });

  it("renews the same text where it is, with its time started over", () => {
    ok("Saved.");
    ok("Removed.");
    pass(OK_MS - 100);
    ok("Saved.");
    expect(texts()).toEqual(["Saved.", "Removed."]);
    pass(100);
    expect(texts()).toEqual(["Saved."]);
    pass(OK_MS - 101);
    expect(texts()).toEqual(["Saved."]);
    pass(1);
    expect(texts()).toEqual([]);
  });

  it("keeps the focus on a renewed message, and counts it as new", () => {
    ok("one");
    ok("two");
    ok("three");
    const close = within(card("one")).getByRole("button", { name: "Close" });
    act(() => close.focus());
    ok("one");
    expect(close).toHaveFocus();
    pass(OK_MS * 2);
    expect(texts()).toEqual(["one"]);
    ok("two");
    ok("three");
    ok("one");
    ok("four");
    expect(texts()).toEqual(["one", "three", "four"]);
  });

  it("reads `ok` out through the region that is always there, `failed` as an alert", () => {
    const region = okRegion();
    expect(region).toHaveAttribute("role", "status");
    expect(region).toBeEmptyDOMElement();
    expect(screen.queryByRole("region", { name: "Messages" })).toBeNull();
    ok("Saved.");
    fail("Not saved.");
    expect(okRegion()).toBe(region);
    expect(screen.getByRole("region", { name: "Messages" })).toBeInTheDocument();
    expect(region).toHaveTextContent(/^Saved\.$/);
    expect(screen.getByRole("alert")).toHaveTextContent(/^Not saved\.$/);
    expect(card("Saved.")).toHaveTextContent("check_circle");
    expect(card("Not saved.")).toHaveTextContent("error");
    expect(card("Not saved.")).not.toHaveTextContent("check_circle");
  });

  it("runs the action once", () => {
    const run = vi.fn();
    ok("Hidden.", { label: "Undo", run });
    const undo = screen.getByRole("button", { name: "Undo" });
    act(() => {
      undo.click();
      undo.click();
    });
    expect(run).toHaveBeenCalledTimes(1);
    expect(texts()).toEqual([]);
  });

  it("tells open dialogs how much room to leave", () => {
    const root = document.documentElement;
    fail("Not saved.");
    expect(root).toHaveAttribute("data-messages");
    expect(root.style.getPropertyValue("--messages-h")).toBe("0px");
    act(() => clearMessages());
    expect(root).not.toHaveAttribute("data-messages");
  });
});

describe("with a dialog open", () => {
  const tab = (shiftKey = false) => fireEvent.keyDown(document.activeElement!, { key: "Tab", shiftKey });

  it("lets Tab reach a message and come back", () => {
    renderBare(
      <ModalShell open onClose={() => {}} title="Remove it?" footer={<button type="button">Remove</button>} />,
    );
    fail("Not saved.");
    const close = within(card("Not saved.")).getByRole("button", { name: "Close" });
    const dialog = screen.getByRole("dialog");
    const [first, last] = [within(dialog).getByTitle("Close (esc)"), within(dialog).getByText("Remove")];

    act(() => last.focus());
    tab();
    expect(close).toHaveFocus();
    tab();
    expect(first).toHaveFocus();
    tab(true);
    expect(close).toHaveFocus();
    tab(true);
    expect(last).toHaveFocus();

    act(() => close.focus());
    fireEvent.click(close);
    expect(texts()).toEqual([]);
  });
});
