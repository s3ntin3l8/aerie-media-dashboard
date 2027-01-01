// Who's watching: the last 24 hours and this week's top viewers.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import { NO_LEVELS } from "@/lib/auth/sections";

const state = vi.hoisted(() => ({ levels: {} as object, data: {} as Record<string, unknown>, now: 0 }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: state.levels }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => state.data, useSnapshot: (pick: (s: unknown) => unknown) => pick(state.data), useSnapshotTime: () => state.now }));

import { WatchStats } from "@/components/streams/WatchStats";

const hours = (over: Record<number, number> = {}) => Array.from({ length: 24 }, (_, i) => over[i] ?? 0);
const people = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `Person ${i + 1}`, plays: 42 - i * 6 }));

beforeEach(() => {
  state.levels = { ...NO_LEVELS, streams: "read" };
  state.now = new Date(2026, 9, 15, 14, 20).getTime();
  state.data = { plays24h: hours({ 5: 6, 22: 3, 23: 1 }), topStats: { users: people(3) } };
});

const bars = (c: HTMLElement) => [...c.querySelectorAll(".aerie-watch-bars > div")] as HTMLElement[];
const sum = (c: HTMLElement) => c.querySelector(".aerie-watch-day .aerie-watch-sum")!.textContent;

describe("WatchStats", () => {
  it("shows nothing without `streams` read", () => {
    state.levels = NO_LEVELS;
    const { container } = render(<WatchStats names />);
    expect(container.innerHTML).toBe("");
  });

  it("sums the day, draws 24 bars to scale and names each hour", () => {
    const { container } = render(<WatchStats names />);
    expect(sum(container)).toBe("10 plays");
    const all = bars(container);
    expect(all).toHaveLength(24);
    expect(all[23].title).toBe("13:20 to 14:20: 1 play");
    expect(all[5].title).toBe("19:20 to 20:20: 6 plays");
    expect((all[5].firstChild as HTMLElement).style.height).toBe("100%");
    expect((all[22].firstChild as HTMLElement).style.height).toBe("50%");
    for (const text of ["24 hours ago", "12 hours ago", "Now"]) expect(screen.getByText(text)).toBeTruthy();
  });

  it("names a tapped bar's hour, until it is tapped again", () => {
    const { container } = render(<WatchStats names />);
    fireEvent.click(bars(container)[22]);
    expect(sum(container)).toBe("12:20 to 13:20: 3 plays");
    fireEvent.click(bars(container)[22]);
    expect(sum(container)).toBe("10 plays");
  });

  it("gives screen readers one sentence instead of the bars", () => {
    const { container } = render(<WatchStats names />);
    expect(screen.getByText("10 plays in the last 24 hours. The busiest hour was 18 hours ago, with 6 plays.")).toHaveClass("sr-only");
    expect(container.querySelector(".aerie-watch-bars")).toHaveAttribute("aria-hidden", "true");
  });

  it.each([
    [23, "the last hour"],
    [22, "1 hour ago"],
  ])("names a busiest bucket %i as %s", (bucket, when) => {
    state.data = { plays24h: hours({ [bucket]: 2 }), topStats: null };
    render(<WatchStats names />);
    expect(screen.getByText(`2 plays in the last 24 hours. The busiest hour was ${when}, with 2 plays.`)).toBeTruthy();
  });

  it("says zero plays", () => {
    state.data = { plays24h: hours(), topStats: { users: [] } };
    const { container } = render(<WatchStats names />);
    expect(sum(container)).toBe("0 plays");
    expect(screen.getByText("No plays in the last 24 hours.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "This week" })).toBeNull();
  });

  it("lists fewer than five people with their share", () => {
    const { container } = render(<WatchStats names />);
    const rows = within(screen.getByRole("region", { name: "This week" })).getAllByRole("listitem");
    expect(rows.map((r) => r.querySelector("strong")!.textContent)).toEqual(["Person 1", "Person 2", "Person 3"]);
    expect(rows[0].textContent).toContain("42 plays");
    expect((container.querySelectorAll(".aerie-watch-share > span")[2] as HTMLElement).style.width).toMatch(/^71\.4/);
  });

  it("lists no more than five, without e-mail domains", () => {
    state.data = { plays24h: [], topStats: { users: [{ name: "sam@example.com", plays: 50 }, ...people(6)] } };
    render(<WatchStats names />);
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByText("sam")).toBeTruthy();
    expect(screen.queryByText(/example\.com/)).toBeNull();
    // No hourly figures: that part is left out.
    expect(screen.queryByRole("region", { name: "Last 24 hours" })).toBeNull();
  });

  it("leaves the people out where names are not shown", () => {
    render(<WatchStats names={false} />);
    expect(screen.queryByRole("region", { name: "This week" })).toBeNull();
    expect(screen.getByRole("region", { name: "Last 24 hours" })).toBeTruthy();
  });

  it("is left out altogether without data", () => {
    state.data = { plays24h: [], topStats: null };
    const { container } = render(<WatchStats names />);
    expect(container.innerHTML).toBe("");
  });
});
