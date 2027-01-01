import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Loading, Skeleton } from "@/components/Skeleton";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe("Skeleton", () => {
  it("is one shape of the given size, hidden from screen readers", () => {
    const { container } = render(<Skeleton w="70%" h={14} radius={6} />);
    const shape = container.firstElementChild!;
    expect(shape).toHaveAttribute("aria-hidden", "true");
    expect(shape).toHaveStyle({ width: "70%", height: "14px", borderRadius: "6px" });
  });
});

describe("Loading", () => {
  const group = <Loading label="Loading the titles…"><Skeleton w={100} h={150} /><Skeleton w={70} h={14} /></Loading>;

  it("stays empty for 150 ms, then shows the shapes and says its label once", () => {
    const { container } = render(group);
    wait(149);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(container.querySelectorAll(".aerie-skeleton")).toHaveLength(0);
    const status = screen.getByRole("status");
    wait(1);
    // The same element: a status that arrives together with its text is often not announced.
    expect(screen.getByRole("status")).toBe(status);
    expect(status).toHaveTextContent(/^Loading the titles…$/);
    expect(screen.getAllByText("Loading the titles…")).toHaveLength(1);
    expect(container.querySelectorAll(".aerie-skeleton")).toHaveLength(2);
  });

  it("leaves no timer behind after a quick answer", () => {
    const { unmount } = render(group);
    wait(100);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
