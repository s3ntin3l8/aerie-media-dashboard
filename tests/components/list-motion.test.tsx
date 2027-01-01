// A row that leaves a list fades and the others close the gap (components/hooks/useListMotion.ts).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render } from "@testing-library/react";
import React from "react";
import { LIST_MOVE_MS, useListMotion } from "@/components/hooks/useListMotion";
import { withMotion } from "../motion";

function List({ rows, value = "" }: { rows: string[]; value?: string }) {
  const ref = useListMotion();
  return (
    <ul ref={ref}>
      {rows.map((r) => (
        <li key={r} id={r}>
          {r} {value}
        </li>
      ))}
    </ul>
  );
}

const animate = vi.fn();
/** Rows are 50px high, one under the other. */
const place = (name: "offsetTop" | "offsetHeight", of: (el: HTMLElement) => number) =>
  Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get() { return of(this as HTMLElement); } });

beforeEach(() => {
  withMotion();
  HTMLElement.prototype.animate = animate as unknown as typeof HTMLElement.prototype.animate;
  place("offsetTop", (el) => [...(el.parentElement?.children ?? [])].filter((c) => !c.hasAttribute("data-ghost")).indexOf(el) * 50);
  place("offsetHeight", () => 50);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  animate.mockReset();
  for (const name of ["offsetTop", "offsetHeight", "animate"]) delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
});

/** The list hears of a change in a microtask. */
const change = (view: ReturnType<typeof render>, ui: React.ReactElement) => act(async () => void view.rerender(ui));
const ghosts = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>("[data-ghost]")];
const moved = () => animate.mock.calls.flatMap(([frames], i) => (frames[0].transform ? [[(animate.mock.contexts[i] as Element).id, frames[0].transform]] : []));

describe("useListMotion", () => {
  it("moves the rows below a removed one up into its place, with a transform only", async () => {
    const view = render(<List rows={["a", "b", "c"]} />);
    await change(view, <List rows={["a", "c"]} />);
    expect(moved()).toEqual([["c", "translate(0px, 50px)"]]);
    const [frames, options] = animate.mock.calls.find(([f]) => f[0].transform)!;
    expect(frames.flatMap(Object.keys)).toEqual(["transform", "transform"]);
    expect(options.duration).toBe(LIST_MOVE_MS);
  });

  it("fades a copy of the removed row where it was, and takes it away again", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const view = render(<List rows={["a", "b"]} />);
    await change(view, <List rows={["b"]} />);
    const [ghost] = ghosts(view.container);
    expect(ghost).toHaveTextContent("a");
    expect(ghost).toHaveAttribute("aria-hidden", "true");
    expect(ghost).toHaveAttribute("inert");
    expect(ghost).not.toHaveAttribute("id");
    expect(ghost.style.position).toBe("absolute");
    expect(ghost.style.top).toBe("0px");
    expect(animate.mock.calls.some(([f]) => f[0].opacity === 1 && f[1].opacity === 0)).toBe(true);
    act(() => void vi.advanceTimersByTime(LIST_MOVE_MS));
    expect(ghosts(view.container)).toHaveLength(0);
  });

  it("moves nothing when only values change, or rows are added or put in another order", async () => {
    const view = render(<List rows={["a", "b"]} value="1%" />);
    await change(view, <List rows={["a", "b"]} value="2%" />);
    await change(view, <List rows={["new", "a", "b"]} value="2%" />);
    await change(view, <List rows={["b", "a", "new"]} value="3%" />);
    expect(animate).not.toHaveBeenCalled();
    expect(ghosts(view.container)).toHaveLength(0);
  });

  it("takes rows that were all replaced for a new list", async () => {
    const view = render(<List rows={["a", "b"]} />);
    await change(view, <List rows={["c"]} />);
    expect(animate).not.toHaveBeenCalled();
    expect(ghosts(view.container)).toHaveLength(0);
  });

  it("does nothing with reduced motion", async () => {
    vi.unstubAllGlobals();
    const view = render(<List rows={["a", "b", "c"]} />);
    await change(view, <List rows={["a", "c"]} />);
    expect(animate).not.toHaveBeenCalled();
    expect(ghosts(view.container)).toHaveLength(0);
  });
});
