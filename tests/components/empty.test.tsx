import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import { Empty } from "@/components/Empty";

const ring = (el: HTMLElement) =>
  [...el.querySelectorAll<HTMLElement>("div")].some((d) => d.style.boxShadow === "inset 0 0 0 1px var(--outline-variant)");

describe("Empty", () => {
  it("sets the icon in a ring for a list that only has nothing yet", () => {
    const { container } = render(<Empty art icon="history" line="Nothing yet" sub="It appears here." />);
    expect(screen.getByText("Nothing yet")).toBeInTheDocument();
    expect(screen.getByText("It appears here.")).toBeInTheDocument();
    expect(ring(container)).toBe(true);
  });

  it("stays plain for something to be set up", () => {
    const { container } = render(<Empty icon="history" line="Not connected" />);
    expect(screen.getByText("Not connected")).toBeInTheDocument();
    expect(ring(container)).toBe(false);
  });
});
