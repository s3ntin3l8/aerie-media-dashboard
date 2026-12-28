import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, act, fireEvent } from "@testing-library/react";
import React from "react";
import { useFocusGuard, FOCUS_CHECK_MS } from "@/components/portal/useFocusGuard";

function Page({ watch = true }: { watch?: boolean }) {
  useFocusGuard(watch);
  return (
    <>
      <button>in the shell</button>
      <div>
        <iframe title="visible" tabIndex={0} />
      </div>
      <div data-app-hidden="">
        <iframe title="hidden" tabIndex={0} />
      </div>
    </>
  );
}

const get = (sel: string) => document.querySelector<HTMLElement>(sel)!;
const focus = (sel: string) => act(() => get(sel).focus());
const tick = () => act(() => void vi.advanceTimersByTime(FOCUS_CHECK_MS));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useFocusGuard", () => {
  it("gives the focus back to the element that had it", () => {
    render(<Page />);
    focus("button");
    focus("[title=hidden]");
    tick();
    expect(get("button")).toHaveFocus();
  });

  it("gives it back to the visible app, which sends the page no event", () => {
    render(<Page />);
    // As in a browser: no focusin when the focus goes into a frame.
    const silent = (e: Event) => e.stopImmediatePropagation();
    window.addEventListener("focusin", silent, true);
    focus("[title=visible]");
    tick();
    focus("[title=hidden]");
    expect(get("[title=hidden]")).toHaveFocus();
    tick();
    expect(get("[title=visible]")).toHaveFocus();
    window.removeEventListener("focusin", silent, true);
  });

  it("looks at once when the window blurs", () => {
    render(<Page />);
    focus("button");
    const silent = (e: Event) => e.stopImmediatePropagation();
    window.addEventListener("focusin", silent, true);
    focus("[title=hidden]");
    act(() => {
      fireEvent.blur(window);
      vi.advanceTimersByTime(0);
    });
    expect(get("button")).toHaveFocus();
    window.removeEventListener("focusin", silent, true);
  });

  it("drops the focus when nothing had it", () => {
    render(<Page />);
    // jsdom leaves a frame focused on blur(); a browser hands the focus to the page.
    const blur = vi.spyOn(get("[title=hidden]"), "blur");
    focus("[title=hidden]");
    tick();
    expect(blur).toHaveBeenCalled();
  });

  it("does nothing without a hidden app", () => {
    render(<Page watch={false} />);
    focus("[title=hidden]");
    tick();
    expect(get("[title=hidden]")).toHaveFocus();
  });
});
