import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";

// .btn in styles/components.css sets a button's height and shape for the whole portal. Before, about 40 page
// rules did it again, each a little different. A page rule may place a button, not reshape it.

const files = (dir: string, end: string) =>
  readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(end)).map((f) => `${dir}/${f}`);

/** Rules that may set it, with the reason. */
const ALLOWED: Record<string, string> = {
  ".surp-kind": "a big tile to choose from, not a button's shape",
  ".aerie-lib-selectkey:not(:focus-visible)": "hidden on a phone until it has the focus",
};
const SHAPE = /(?:^|[;{\s])(min-height|height|border-radius)\s*:/;

/** Every class that stands beside `btn` in a component: a rule for it is a rule for a button. */
function buttonClasses(sources: string[]): Set<string> {
  const found = new Set<string>();
  for (const source of sources) {
    for (const [, text] of source.matchAll(/["'`]((?:btn|btn-[a-z]+)(?=[\s"'`])[^"'`]*)/g)) {
      for (const name of text.split(/\s+/)) if (/^[a-z][\w-]*$/.test(name)) found.add(name);
    }
  }
  return found;
}

/** The rules of a style sheet, also those inside @media. */
function rules(css: string): { selector: string; body: string }[] {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...plain.matchAll(/([^{};]+)\{([^{}]*)\}/g)].flatMap(([, selectors, body]) =>
    selectors.split(/,(?![^(]*\))/).map((selector) => ({ selector: selector.trim().replace(/\s+/g, " "), body })),
  );
}

/** Whether the element a selector ends in is a button. */
function stylesButton(selector: string, classes: Set<string>): boolean {
  const last = selector.split(/[\s>+~]+(?![^(]*\))/).pop() ?? "";
  if (last.includes("::")) return false;
  return [...last.replace(/:(?:not|has)\([^)]*\)/g, "").matchAll(/\.([\w-]+)/g)].some(([, name]) => classes.has(name));
}

const reshaping = (css: string, classes: Set<string>) =>
  rules(css).filter(({ selector, body }) => SHAPE.test(body) && stylesButton(selector, classes)).map((r) => r.selector);

const classes = buttonClasses([...files("components", ".tsx"), ...files("app", ".tsx")].map((f) => readFileSync(f, "utf8")));

describe("the shape of a button", () => {
  it("knows the classes that stand beside .btn", () => {
    for (const name of ["btn", "btn-primary", "disc-action", "title-action", "surp-kind"]) expect(classes).toContain(name);
    expect(classes).not.toContain("aerie-shell-btn");
  });

  it("notices a page rule that reshapes one", () => {
    const css = `
      .page .btn { min-height: 44px; }
      @media (max-width: 768px) { .title-action { flex: 1; border-radius: 4px; } }
      .row, .foot .btn:last-child { height: 48px; }
      .btn .icon { height: 20px; }
      .foot .btn { flex: 1; line-height: 1.2; }`;
    expect(reshaping(css, classes)).toEqual([".page .btn", ".title-action", ".foot .btn:last-child"]);
  });

  it.each(files("styles", ".css").filter((f) => f !== "styles/components.css"))("%s leaves it alone", (file) => {
    expect(reshaping(readFileSync(file, "utf8"), classes).filter((s) => !(s in ALLOWED))).toEqual([]);
  });

  it("has no other rule in the shared sheet that sets it", () => {
    const own = [".btn", ".btn-sm", ".btn-xs"];
    expect(reshaping(readFileSync("styles/components.css", "utf8"), classes).filter((s) => !own.includes(s))).toEqual([]);
  });

  it("is a pill as tall as the control tokens say", () => {
    const shared = rules(readFileSync("styles/components.css", "utf8"));
    const body = (selector: string) => shared.find((r) => r.selector === selector)?.body ?? "";
    expect(body(".btn")).toContain("min-height: var(--control-h)");
    expect(body(".btn")).toContain("border-radius: 9999px");
    for (const small of [".btn-sm", ".btn-xs"]) expect(body(small)).toContain("min-height: var(--control-h-sm)");
    for (const colour of [".btn-primary", ".btn-secondary", ".btn-tonal", ".btn-ghost", ".btn-danger"]) {
      expect(body(colour)).not.toBe("");
      expect(body(colour)).not.toMatch(/height|radius|padding|font-size/);
    }
  });
});
