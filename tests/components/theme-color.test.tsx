// The browser's colour: one tag, set before the first paint and with every change of theme.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { applyTheme, THEME_COLORS, THEME_SCRIPT } from "@/lib/theme";

const tags = () => [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map((m) => m.content);
const beforePaint = () => new Function(THEME_SCRIPT)();

beforeEach(() => localStorage.clear());
afterEach(() => {
  document.head.innerHTML = "";
  document.documentElement.className = "";
});

describe("theme colour", () => {
  it("is the dark colour by default and the light one for a saved light theme", () => {
    beforePaint();
    expect(tags()).toEqual(["#0b1326"]);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    document.head.innerHTML = "";
    localStorage.setItem("aerie.theme", "light");
    beforePaint();
    expect(tags()).toEqual(["#f8fafb"]);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("changes the same tag with the theme", () => {
    beforePaint();
    applyTheme("light");
    expect(tags()).toEqual(["#f8fafb"]);
    applyTheme("dark");
    expect(tags()).toEqual(["#0b1326"]);
  });

  it("matches --background and color-scheme of the stylesheet", () => {
    const css = readFileSync("styles/colors_and_type.css", "utf8");
    const [light, dark] = [css.slice(css.indexOf(":root {"), css.indexOf("\n.dark {")), css.slice(css.indexOf("\n.dark {"))];
    expect(light).toMatch(new RegExp(`--background:\\s+${THEME_COLORS.light};`));
    expect(dark).toMatch(new RegExp(`--background:\\s+${THEME_COLORS.dark};`));
    expect(light).toContain("color-scheme: light;");
    expect(dark).toContain("color-scheme: dark;");
  });
});
