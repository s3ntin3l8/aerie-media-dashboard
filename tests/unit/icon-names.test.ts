import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "fs";
import path from "path";
import names from "@/lib/icons/names.json";

// The small icon font holds only lib/icons/names.json. A name it lacks still draws, but makes the page
// load the full font (over 1 MB), so a new icon must be added to it.
const NAMED = [/<(?:Icon|Glyph)\b[^>]*?\bname="([a-z0-9_]+)"/g, /\bicon="([a-z0-9_]+)"/g, /\bicon:\s*"([a-z0-9_]+)"/g];
// Names chosen in an expression: name={open ? "expand_less" : "expand_more"}. Compared words aren't names.
const CHOSEN = /<(?:Icon|Glyph)\b[^>]*?\bname=\{([^{}]*)\}/g;
const chosen = (text: string) =>
  [...text.matchAll(CHOSEN)].flatMap((m) => [...m[1].replace(/[!=]==?\s*"[^"]*"/g, "").matchAll(/"([a-z0-9_]+)"/g)].map((w) => w[1]));

const files = ["app", "components", "lib"].flatMap((dir) =>
  readdirSync(path.resolve(__dirname, "../..", dir), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.tsx?$/.test(e.name))
    .map((e) => path.join(e.parentPath, e.name)),
);

describe("the small icon font", () => {
  it("holds every icon the code names", () => {
    const used = files.flatMap((file) => {
      const text = readFileSync(file, "utf8");
      return [...NAMED.flatMap((re) => [...text.matchAll(re)].map((m) => m[1])), ...chosen(text)];
    });
    expect(used.length).toBeGreaterThan(100);
    const missing = [...new Set(used)].filter((name) => !names.includes(name));
    expect(missing, "Run `npm run icons` (a name that stays missing is not a Material Symbol).").toEqual([]);
  });

  it("holds the icons of the demo's services, which show when a logo can't load", () => {
    const demo = readFileSync(path.resolve(__dirname, "../../scripts/demo/config.mjs"), "utf8");
    const used = [...demo.matchAll(/\bicon:\s*"([a-z0-9_]+)"/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(5);
    expect(used.filter((name) => !names.includes(name))).toEqual([]);
  });

  it("stays small", () => {
    const font = readFileSync(path.resolve(__dirname, "../../styles/fonts/icons.woff2"));
    expect(font.length).toBeLessThan(80 * 1024);
  });
});
