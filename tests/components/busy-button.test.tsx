import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";
import React, { useState } from "react";
import { BusyButton } from "@/components/BusyButton";
import { Btn } from "@/components/primitives";
import { disableChanges } from "@/lib/offline/guard";

// A browser turns Enter and Space on a button, and Enter in a form's field, into a click on the button.
// jsdom doesn't, so a click stands for all three.

afterEach(cleanup);

function Sender({ send }: { send: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Btn
        busy={busy}
        busyText="Sending"
        onClick={() => {
          setBusy(true);
          send();
        }}
      >
        Send
      </Btn>
      <button type="button" onClick={() => setBusy(false)}>
        Answer
      </button>
    </>
  );
}

describe("a busy button", () => {
  it("sends nothing more, keeps its label and the focus, and says what is going on", () => {
    const send = vi.fn();
    render(<Sender send={send} />);
    const button = screen.getByRole("button", { name: "Send" });
    button.focus();
    expect(button).not.toHaveAttribute("aria-busy");
    fireEvent.click(button);
    fireEvent.click(button);
    expect(send).toHaveBeenCalledOnce();
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toBeEnabled();
    expect(button).toHaveAccessibleName("Send");
    expect(screen.getByText("Sending")).toHaveAttribute("aria-live", "polite");

    fireEvent.click(screen.getByRole("button", { name: "Answer" }));
    button.focus();
    expect(button).not.toHaveAttribute("aria-busy");
    expect(screen.queryByText("Sending")).toBeNull();
    fireEvent.click(button);
    expect(send).toHaveBeenCalledTimes(2);
    expect(button).toHaveFocus();
  });

  it("does not send a form twice", () => {
    const submit = vi.fn();
    function Form() {
      const [busy, setBusy] = useState(false);
      return (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
            setBusy(true);
          }}
        >
          <BusyButton type="submit" busy={busy}>
            Save
          </BusyButton>
        </form>
      );
    }
    render(<Form />);
    const button = screen.getByRole("button", { name: "Save" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(submit).toHaveBeenCalledOnce();
  });

  it("stays off while Aerie is away, also when it was busy as the connection went", async () => {
    const send = vi.fn();
    const ui = (busy: boolean, disabled?: boolean) => (
      <BusyButton className="btn btn-primary" busy={busy} disabled={disabled} onClick={send}>
        Send
      </BusyButton>
    );
    const view = render(ui(true));
    const button = screen.getByRole("button", { name: "Send" });
    const restore = disableChanges();
    expect(button).toBeDisabled();
    view.rerender(ui(false));
    await Promise.resolve();
    expect(button).toBeDisabled();
    restore();
    expect(button).toBeEnabled();
  });

  it("is turned off again when the view enables it while Aerie is away", async () => {
    const ui = (busy: boolean) => (
      <BusyButton className="btn btn-primary" busy={busy} disabled>
        Send
      </BusyButton>
    );
    const view = render(ui(false));
    const restore = disableChanges();
    view.rerender(ui(true));
    await Promise.resolve();
    expect(screen.getByRole("button")).toBeDisabled();
    restore();
  });

  // jsdom draws nothing, so the look is read from the sheet.
  it("shows its spinner late, without fading, and stands still with reduced motion", () => {
    const css = readFileSync("styles/components.css", "utf8");
    const busy = css.slice(css.indexOf("/* ── BUSY"), css.indexOf("/* ── CHIP"));
    const animations = [...busy.matchAll(/animation:\s*([^;]+);/g)].flatMap((m) => m[1].split(","));
    expect(animations.length).toBeGreaterThan(4);
    for (const one of animations) expect(one).toContain("var(--busy-delay)");
    expect(busy).not.toMatch(/opacity: 0\.\d/);
    // Nothing here outranks the app-wide rule that stops movement.
    expect(busy).not.toContain("!important");
    expect(busy).toContain(".sr-only.busy-status { position: fixed");
    expect(readFileSync("styles/colors_and_type.css", "utf8")).toContain("--busy-delay: 150ms");
    const motion = readFileSync("styles/motion.css", "utf8");
    for (const name of ["busyHide", "busyRoom", "busyPad", "busyPadXs"]) expect(motion).toContain(`@keyframes ${name} `);
  });
});
