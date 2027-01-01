import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";

// Everything that can be pressed answers at once (styles/press.css). A new `cursor: pointer` needs a
// pressed look there: a button, link or summary has one already, anything else is listed by its class.

/** Selectors that may be without one of their own, with the reason. */
const EXCEPTIONS: Record<string, string> = {
  ".perm-opt input": "fills its .perm-opt label, which has the look",
  ".unw-pick input": "inside its .unw-pick label, which has the look",
};

/** Tags the default rule covers. */
const NATIVE = ["button", "a", "summary", "select"];

const read = (path: string) => readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const press = read("styles/press.css");
const sheets = [
  ...readdirSync("styles").filter((f) => f.endsWith(".css") && f !== "press.css").map((f) => `styles/${f}`),
  "app/globals.css",
];

/** Split a selector list at the commas outside brackets. */
function split(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let part = "";
  for (const char of list) {
    if (char === "(" || char === "[") depth++;
    if (char === ")" || char === "]") depth--;
    if (char === "," && depth === 0) {
      parts.push(part);
      part = "";
    } else part += char;
  }
  return [...parts, part].map((p) => p.trim().replace(/\s+/g, " ")).filter(Boolean);
}

const rules = (css: string) =>
  [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim(), body }));

const pointers = sheets.flatMap((file) =>
  rules(read(file))
    .filter((r) => /cursor\s*:\s*pointer/.test(r.body))
    .flatMap((r) => split(r.selector)),
);

const pressed = rules(press).filter((r) => r.selector.includes(":active"));
/** Every class a pressed rule names, without those it only excludes. */
const classes = new Set(
  pressed.flatMap((r) => [...r.selector.replace(/:not\([^()]*(\([^()]*\))?[^()]*\)/g, "").matchAll(/\.([\w-]+)/g)].map((m) => m[1])),
);

function covered(selector: string): boolean {
  const compounds = selector.replace(/:(not|has)\([^)]*\)|\[[^\]]*\]/g, "").split(/[\s>+~]+/);
  const last = compounds[compounds.length - 1];
  if (NATIVE.includes(last.split(/[.:]/)[0])) return true;
  const named = (text: string) => [...text.matchAll(/\.([\w-]+)/g)].some((m) => classes.has(m[1]));
  // A bare tag (a label, a table row) goes by the class it stands in.
  return last.includes(".") ? named(last) : named(compounds.join(" "));
}

describe("the pressed look", () => {
  it("is loaded for every page", () => {
    expect(readFileSync("app/layout.tsx", "utf8")).toContain('import "../styles/press.css";');
  });

  it("covers everything that shows a pointer", () => {
    expect(pointers.length).toBeGreaterThan(40);
    expect(pointers.filter((s) => !(s in EXCEPTIONS) && !covered(s))).toEqual([]);
  });

  it("keeps no exception nobody needs", () => {
    expect(Object.keys(EXCEPTIONS).filter((s) => !pointers.includes(s))).toEqual([]);
  });

  it("gives the native controls a look by default", () => {
    const first = pressed[0].selector;
    for (const tag of NATIVE) expect(first).toMatch(new RegExp(`[(,]\\s*${tag}\\s*[,)]`));
  });

  it("is the only place with one", () => {
    expect(sheets.filter((file) => read(file).includes(":active"))).toEqual([]);
  });

  it("leaves what is disabled or busy alone", () => {
    const shrinking = pressed.filter((r) => /scale\s*:\s*0\./.test(r.body) && !r.selector.includes(".title-link"));
    expect(shrinking.length).toBeGreaterThan(3);
    for (const { selector } of shrinking) expect(selector).toContain(':not(:disabled, [aria-disabled="true"], [aria-busy="true"]');
  });

  it("shrinks no inline link, which could not move", () => {
    expect(read("styles/admin-services.css")).toMatch(/\.admin-svc-link \{[^}]*display: inline-block/);
  });

  it("fades a table row's tint on its cells and leaves a dead row alone", () => {
    const cells = rules(press).filter((r) => />\s*td(?![\w-])/.test(r.selector));
    expect(cells.map((r) => r.body.includes("var(--dur-fast)") || r.body.includes("transition: none"))).toEqual([true, true]);
    expect(cells[1].selector).toContain('[aria-disabled="true"]');
  });

  it("starts at once", () => {
    for (const { selector, body } of pressed.filter((r) => /scale\s*:\s*0\./.test(r.body))) {
      expect(body, selector).toContain("transition: none");
    }
  });

  it("moves nothing with reduced motion", () => {
    const reduced = press.slice(press.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toContain("scale: none");
    expect(reduced).not.toMatch(/scale\s*:\s*0\./);
  });

  it("takes the browser's grey box away only where it stands in", () => {
    expect(press.match(/-webkit-tap-highlight-color/g)).toHaveLength(1);
    expect(sheets.filter((file) => read(file).includes("tap-highlight"))).toEqual([]);
  });
});
