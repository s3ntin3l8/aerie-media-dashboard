import React, { useState } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RowMenu } from "@/components/downloads/RowMenu";
import { MENU_LEAVE_MS, useMenu } from "@/components/hooks/useMenu";
import { OVERLAY_LEAVE_MS } from "@/components/hooks/useOverlay";
import { ModalShell } from "@/components/modals/ModalShell";
import { useDialogFocus } from "@/components/portal/AllApps";
import { clearMessages, MESSAGE_LEAVE_MS, useMessage } from "@/components/portal/MessageProvider";
import { render as renderWithMessages } from "../messages";
import { withMotion } from "../motion";

const setModalOpen = vi.hoisted(() => vi.fn());
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ setModalOpen }) }));

beforeEach(() => {
  vi.useFakeTimers();
  withMotion();
  setModalOpen.mockClear();
});
afterEach(() => {
  act(() => void vi.runOnlyPendingTimers());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const pictures = () => [...document.querySelectorAll<HTMLElement>("[data-leaving-overlay]")];
const press = (name: string) => {
  const button = screen.getByRole("button", { name });
  act(() => button.focus());
  fireEvent.click(button);
  return button;
};

/** The two ways dialogs are used: `open` turned off, and taken out by the caller. */
function Page({ out, children }: { out?: boolean; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const shell = (
    <ModalShell open={open} onClose={() => setOpen(false)} title="Remove it?">
      {children}
      <button type="button" onClick={() => setOpen(false)}>Save</button>
    </ModalShell>
  );
  return (
    <div className="aerie-dl" id="page">
      <button type="button" onClick={() => setOpen(true)}>Open</button>
      {out ? open && shell : shell}
    </div>
  );
}

describe("a dialog that closes", () => {
  const ways: [string, () => void][] = [
    ["Escape", () => fireEvent.keyDown(window, { key: "Escape" })],
    ["the backdrop", () => fireEvent.mouseDown(screen.getByRole("dialog").parentElement!)],
    ["Close", () => fireEvent.click(screen.getByTitle("Close (esc)"))],
    ["saving", () => fireEvent.click(screen.getByText("Save"))],
  ];
  it.each(ways.flatMap(([name, close]) => [[name, false, close], [name, true, close]] as const))(
    "by %s (taken out by its caller: %s) is seen leaving, then gone, with the focus back at once",
    (_name, out, close) => {
      render(<Page out={out} />);
      const opener = press("Open");
      expect(screen.getByRole("dialog")).toHaveFocus();
      close();

      expect(opener).toHaveFocus();
      expect(setModalOpen).toHaveBeenLastCalledWith(false);
      expect(screen.queryByRole("dialog")).toBeNull();
      const [picture] = pictures();
      expect(picture).toHaveTextContent("Remove it?");
      expect(picture).toHaveAttribute("inert");
      expect(picture).toHaveAttribute("aria-hidden", "true");
      // styles/messages.css and the page look for these.
      expect(picture.querySelector("[aria-modal], [role=dialog], [id]")).toBeNull();

      pass(OVERLAY_LEAVE_MS - 1);
      expect(pictures()).toHaveLength(1);
      pass(1);
      expect(pictures()).toHaveLength(0);
      expect(document.querySelector("[data-leaving-scope]")).toBeNull();
    },
  );

  it("keeps the styles that reach it from the page, without the page's id", () => {
    render(<Page />);
    press("Open");
    fireEvent.click(screen.getByText("Save"));
    const scope = pictures()[0].parentElement!;
    expect(scope.closest(".aerie-dl")).not.toBeNull();
    expect(document.querySelectorAll("#page")).toHaveLength(1);
  });

  it("shows what was typed and chosen, and takes no choice from the page", () => {
    render(
      <>
        <input type="radio" name="how" aria-label="On the page" defaultChecked />
        <Page out>
          <input type="text" aria-label="Name" />
          <textarea aria-label="Reason" />
          <input type="checkbox" aria-label="Sure" />
        </Page>
      </>,
    );
    press("Open");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ada" } });
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: "Too big" } });
    fireEvent.click(screen.getByLabelText("Sure"));
    fireEvent.click(screen.getByText("Save"));
    const [picture] = pictures();
    expect(picture.querySelector("input")).toHaveValue("Ada");
    expect(picture.querySelector("textarea")).toHaveValue("Too big");
    expect(picture.querySelector("[type=checkbox]")).toBeChecked();
    expect(picture.querySelector("[name]")).toBeNull();
    expect(screen.getByLabelText("On the page")).toBeChecked();
  });

  it("goes on with what moves in it, and starts nothing over", () => {
    // jsdom has no animations: a spinner that runs, and an entrance that has ended.
    const made: { on: string; name: string; currentTime: number; cancel: () => void }[] = [];
    const animate = (root: Element, selector: string, animationName: string, currentTime: number) => {
      const target = root.querySelector(selector)!;
      const animation = { effect: { target, pseudoElement: null }, animationName, currentTime, cancel: vi.fn() };
      if (root.hasAttribute("data-leaving-overlay")) made.push(Object.assign(animation, { on: selector, name: animationName }));
      return animation;
    };
    const proto = Element.prototype as unknown as { getAnimations?: (this: Element) => unknown[] };
    proto.getAnimations = function () {
      return this.hasAttribute("data-leaving-overlay")
        ? [animate(this, "[data-leaving-card]", "modalOut", 0), animate(this, "i", "aerieSpin", 0), animate(this, "b", "fadeIn", 0)]
        : [animate(this, ".aerie-modal-card", "modalIn", 200), animate(this, "i", "aerieSpin", 730)];
    };
    try {
      render(<Page><i /><b /></Page>);
      press("Open");
      fireEvent.click(screen.getByText("Save"));
      const [card, spinner, entrance] = made;
      expect(card.currentTime).toBe(0);
      expect(card.cancel).not.toHaveBeenCalled();
      expect(spinner.currentTime).toBe(730);
      expect(spinner.cancel).not.toHaveBeenCalled();
      expect(entrance.cancel).toHaveBeenCalled();
    } finally {
      delete proto.getAnimations;
    }
  });

  it("is shown once when it is opened again at once, and stays open", () => {
    render(<Page />);
    press("Open");
    fireEvent.click(screen.getByText("Save"));
    pass(50);
    press("Open");
    expect(pictures()).toHaveLength(0);
    expect(screen.getAllByText("Remove it?")).toHaveLength(1);
    pass(OVERLAY_LEAVE_MS * 2);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("leaves even when the page goes with it, and no timer stays", () => {
    const { unmount } = render(<Page />);
    press("Open");
    unmount();
    expect(pictures()).toHaveLength(1);
    pass(OVERLAY_LEAVE_MS);
    expect(pictures()).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("is gone at once with reduced motion, with the focus back", () => {
    vi.unstubAllGlobals();
    render(<Page />);
    const opener = press("Open");
    fireEvent.click(screen.getByText("Save"));
    expect(pictures()).toHaveLength(0);
    // jsdom may have a frame of its own waiting; a picture's timer would be there much longer.
    pass(OVERLAY_LEAVE_MS / 2);
    expect(vi.getTimerCount()).toBe(0);
    expect(opener).toHaveFocus();
  });

  it("works under StrictMode, which runs effects twice", () => {
    render(<Page />, { wrapper: React.StrictMode });
    press("Open");
    expect(pictures()).toHaveLength(0);
    expect(screen.getByRole("dialog")).toHaveFocus();
  });

  it("gives the focus to a button that was off until it closed", () => {
    function Busy() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" disabled={open} onClick={() => setOpen(true)}>Open</button>
          <ModalShell open={open} onClose={() => setOpen(false)} title="T" />
        </>
      );
    }
    render(<Busy />);
    const opener = press("Open");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(opener).toHaveFocus();
  });
});

describe("a dialog that opens another one", () => {
  function Steps() {
    const [step, setStep] = useState(0);
    return (
      <>
        <button type="button" onClick={() => setStep(1)}>Open</button>
        {step === 1 && (
          <ModalShell open onClose={() => setStep(0)} title="First">
            <button type="button" onClick={() => setStep(2)}>Next</button>
          </ModalShell>
        )}
        {step === 2 && (
          <ModalShell open onClose={() => setStep(0)} title="Second">
            <input aria-label="Name" autoFocus />
          </ModalShell>
        )}
      </>
    );
  }

  it("leaves below it; the focus is in the second, and goes back to the page after it", () => {
    render(<Steps />);
    const opener = press("Open");
    press("Next");
    const second = screen.getByRole("dialog", { name: "Second" });
    expect(screen.getByLabelText("Name")).toHaveFocus();
    expect(setModalOpen).toHaveBeenLastCalledWith(true);
    const [first] = pictures();
    expect(first).toHaveTextContent("First");
    expect(Number(first.style.zIndex)).toBeLessThan(Number(second.parentElement!.style.zIndex));

    pass(OVERLAY_LEAVE_MS);
    expect(pictures()).toHaveLength(0);
    expect(second).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(opener).toHaveFocus();
  });
});

describe("a panel or sheet with useDialogFocus", () => {
  function Panel({ onClose }: { onClose: () => void }) {
    const ref = React.useRef<HTMLDivElement>(null);
    useDialogFocus(ref, onClose);
    return (
      <div className="aerie-status-scrim">
        <div ref={ref} role="dialog" aria-modal="true" aria-label="Status" tabIndex={-1} className="aerie-status-sheet">All is well</div>
      </div>
    );
  }
  function Host() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>Open</button>
        {open && <Panel onClose={() => setOpen(false)} />}
      </>
    );
  }
  it("leaves in the same way", () => {
    render(<Host />);
    const opener = press("Open");
    expect(screen.getByRole("dialog")).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(opener).toHaveFocus();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(pictures()[0].firstElementChild).toHaveClass("aerie-status-sheet");
    pass(OVERLAY_LEAVE_MS);
    expect(pictures()).toHaveLength(0);
  });
});

describe("a menu", () => {
  function Menu() {
    const { mounted, menuProps, toggle, close, wrapRef, triggerRef, onMenuKey, onBlur } = useMenu();
    return (
      <div ref={wrapRef} onBlur={onBlur}>
        <button ref={triggerRef} type="button" onClick={toggle}>Account</button>
        {mounted && (
          <div role="menu" className="aerie-menu" onKeyDown={onMenuKey} {...menuProps}>
            <button type="button" role="menuitem" onClick={close}>Theme</button>
          </div>
        )}
      </div>
    );
  }

  it("gives the focus back at once and stays for its way out, out of reach", () => {
    render(<Menu />);
    const trigger = press("Account");
    const item = screen.getByRole("menuitem");
    expect(item).toHaveFocus();
    fireEvent.click(item);
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole("menu")).toBeNull();
    const menu = document.querySelector(".aerie-menu")!;
    expect(menu).toHaveAttribute("inert");
    pass(MENU_LEAVE_MS);
    expect(menu).not.toBeInTheDocument();
  });

  it("opened again on its way out is one menu that stays", () => {
    render(<Menu />);
    press("Account");
    fireEvent.click(screen.getByRole("menuitem"));
    pass(MENU_LEAVE_MS / 2);
    press("Account");
    pass(MENU_LEAVE_MS * 3);
    expect(document.querySelectorAll(".aerie-menu")).toHaveLength(1);
    expect(document.querySelector(".aerie-menu")).not.toHaveAttribute("inert");
    expect(screen.getByRole("menuitem")).toHaveFocus();
  });

  it("of a row leaves too, and its dialog gives the focus back to the row", () => {
    function Row() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <RowMenu name="Dune" entries={[{ label: "Remove", icon: "delete", onSelect: () => setOpen(true) }]} />
          {open && <ModalShell open onClose={() => setOpen(false)} title="Remove it?" />}
        </>
      );
    }
    render(<Row />);
    const trigger = press("Actions for Dune");
    press("Remove");
    const list = document.querySelector(".aerie-dl-rowmenu > ul")!;
    expect(list).toHaveAttribute("data-leaving");
    expect(screen.getByRole("dialog")).toHaveFocus();
    pass(MENU_LEAVE_MS);
    expect(list).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(trigger).toHaveFocus();
  });
});

describe("a message", () => {
  const sender = {} as ReturnType<typeof useMessage>;
  function Sender() {
    Object.assign(sender, useMessage());
    return <button type="button">Page</button>;
  }
  const fail = (text: string) => act(() => sender.show({ text, tone: "failed" }));
  const cards = () => [...document.querySelectorAll<HTMLElement>(".aerie-messages > li")];
  afterEach(() => act(() => clearMessages()));

  it("keeps its text and place while it leaves, and gives the focus back", () => {
    renderWithMessages(<Sender />);
    fail("one");
    fail("two");
    const page = screen.getByRole("button", { name: "Page" });
    act(() => page.focus());
    const close = within(cards()[0]).getByRole("button", { name: "Close" });
    act(() => close.focus());
    fireEvent.click(close);

    expect(page).toHaveFocus();
    expect(cards().map((c) => c.querySelector(".aerie-message-text")!.textContent)).toEqual(["one", "two"]);
    expect(cards()[0]).toHaveAttribute("inert");
    expect(cards()[1]).not.toHaveAttribute("inert");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    pass(MESSAGE_LEAVE_MS);
    expect(cards()).toHaveLength(1);
  });

  it("gives the focus back with reduced motion too", () => {
    vi.unstubAllGlobals();
    renderWithMessages(<Sender />);
    fail("one");
    const page = screen.getByRole("button", { name: "Page" });
    act(() => page.focus());
    const close = screen.getByRole("button", { name: "Close" });
    act(() => close.focus());
    fireEvent.click(close);
    expect(cards()).toHaveLength(0);
    expect(page).toHaveFocus();
  });

  it("sent again while it leaves is seen once", () => {
    renderWithMessages(<Sender />);
    fail("one");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fail("one");
    expect(cards()).toHaveLength(1);
    expect(cards()[0]).not.toHaveAttribute("inert");
    pass(MESSAGE_LEAVE_MS * 2);
    expect(cards()).toHaveLength(1);
  });

  it("no longer holds room open once the last one has left", () => {
    renderWithMessages(<Sender />);
    fail("one");
    expect(document.documentElement).toHaveAttribute("data-messages");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(document.documentElement).not.toHaveAttribute("data-messages");
    pass(MESSAGE_LEAVE_MS);
    expect(cards()).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
