// A dialog loaded on its first opening: when it is loaded, its frame, the focus, and a load that fails.
import { describe, it, expect, vi, afterEach } from "vitest";
import React, { useState } from "react";
import { screen, fireEvent, act, within } from "@testing-library/react";

vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ setModalOpen: () => {} }) }));

import { lazyDialog, LOAD_FAILED } from "@/components/modals/lazyDialog";
import { ModalShell } from "@/components/modals/ModalShell";
import { clearMessages } from "@/components/portal/MessageProvider";
import { LOADING_DELAY_MS } from "@/components/Skeleton";
import { render } from "../messages";
import { withMotion } from "../motion";

type Props = { onClose: () => void };
const Dialog = ({ onClose }: Props) => (
  <ModalShell open title="Choose" onClose={onClose}>
    <p>The dialog itself</p>
  </ModalShell>
);

/** A load that the test settles. */
function deferred() {
  let resolve!: () => void;
  let reject!: () => void;
  const promise = new Promise<typeof Dialog>((yes, no) => {
    resolve = () => yes(Dialog);
    reject = () => no(new Error("ChunkLoadError"));
  });
  return { promise, resolve, reject };
}

function setup() {
  const loads: ReturnType<typeof deferred>[] = [];
  const load = vi.fn(() => {
    loads.push(deferred());
    return loads[loads.length - 1].promise;
  });
  const Lazy = lazyDialog<Props>(load, () => ({ title: "Choose" }));
  function Page() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)} {...Lazy.preloadOn}>Open</button>
        {open && <Lazy onClose={() => setOpen(false)} />}
      </>
    );
  }
  render(<Page />);
  const button = screen.getByRole("button", { name: "Open" });
  const press = () => {
    act(() => button.focus());
    fireEvent.click(button);
  };
  return { load, loads, button, press };
}

const settle = async (how: () => void) => act(async () => how());
const later = () => act(() => vi.advanceTimersByTime(LOADING_DELAY_MS));
const close = () => fireEvent.click(screen.getByTitle("Close (esc)"));

afterEach(() => {
  act(clearMessages);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("lazyDialog", () => {
  it("loads nothing until it is opened, then takes the focus and gives it back", async () => {
    const { load, loads, button, press } = setup();
    expect(load).not.toHaveBeenCalled();
    press();
    expect(load).toHaveBeenCalledTimes(1);
    await settle(loads[0].resolve);
    const dialog = screen.getByRole("dialog", { name: "Choose" });
    expect(dialog).toHaveTextContent("The dialog itself");
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    close();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
    // Loaded once: the next opening has it at once.
    press();
    expect(screen.getByRole("dialog")).toHaveTextContent("The dialog itself");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the pointer", (b: HTMLElement) => fireEvent.pointerEnter(b)],
    ["a touch", (b: HTMLElement) => fireEvent.pointerDown(b)],
    ["the focus", (b: HTMLElement) => fireEvent.focus(b)],
  ])("is loaded ahead when %s reaches the button, and not shown", async (_, reach) => {
    const { load, loads, button } = setup();
    reach(button);
    expect(load).toHaveBeenCalledTimes(1);
    await settle(loads[0].resolve);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows nothing for a quick load, then its frame with a loading state", () => {
    vi.useFakeTimers();
    const { press } = setup();
    press();
    expect(screen.queryByRole("dialog")).toBeNull();
    later();
    const frame = screen.getByRole("dialog", { name: "Choose" });
    expect(within(frame).getByRole("status")).toHaveTextContent("Loading");
  });

  it("can be closed while it loads, and stays closed when the file arrives", async () => {
    vi.useFakeTimers();
    const { loads, button, press } = setup();
    press();
    later();
    close();
    expect(document.activeElement).toBe(button);
    await settle(loads[0].resolve);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("replaces its frame without showing that one leaving, and the focus returns to the button", async () => {
    vi.useFakeTimers();
    withMotion();
    const { loads, button, press } = setup();
    press();
    later();
    await settle(loads[0].resolve);
    expect(document.querySelector("[data-leaving-overlay]")).toBeNull();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("data-arrived");
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    close();
    // The dialog itself is seen leaving as always.
    expect(document.querySelector("[data-leaving-overlay]")).not.toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("leaves the next dialog its arrival when a frame made way for none", async () => {
    vi.useFakeTimers();
    const { loads, press } = setup();
    press();
    later();
    // Replaced and closed in one update: no dialog takes the frame's place.
    document.querySelector('[role="dialog"] span:not([class])')!.setAttribute("data-replaced", "");
    close();
    await act(async () => {});
    await settle(loads[0].resolve);
    press();
    expect(screen.getByRole("dialog")).not.toHaveAttribute("data-arrived");
  });

  it("says that a load failed, offers to reload, and the next press tries again", async () => {
    const { load, loads, press } = setup();
    press();
    await settle(loads[0].reject);
    expect(screen.getByRole("alert")).toHaveTextContent(LOAD_FAILED);
    expect(screen.queryByRole("dialog")).toBeNull();
    // jsdom can't reload a page, so only that it is offered.
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
    press();
    expect(load).toHaveBeenCalledTimes(2);
    await settle(loads[1].resolve);
    expect(screen.getByRole("dialog")).toHaveTextContent("The dialog itself");
  });

  it("says nothing when loading ahead fails", async () => {
    const { load, loads, button, press } = setup();
    fireEvent.pointerEnter(button);
    await settle(loads[0].reject);
    expect(screen.queryByRole("alert")).toBeNull();
    press();
    expect(load).toHaveBeenCalledTimes(2);
  });
});
