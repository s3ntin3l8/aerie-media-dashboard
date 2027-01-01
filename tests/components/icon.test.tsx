import { describe, it, expect } from "vitest";
import React from "react";
import { render } from "@testing-library/react";
import { Icon } from "@/components/primitives";

const icon = (name: string) => render(<Icon name={name} />).container.firstElementChild!;

describe("Icon", () => {
  it("draws a name from the small font without another class", () => {
    expect(icon("search").classList.contains("icon-full")).toBe(false);
  });

  it("asks for the full font for a name the small one lacks", () => {
    expect(icon("rocket_launch_not_named").classList.contains("icon-full")).toBe(true);
  });
});
