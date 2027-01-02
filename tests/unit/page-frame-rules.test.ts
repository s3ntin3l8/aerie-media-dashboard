import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";

// Every page starts at the same left edge: a page container takes its side padding and its width from
// the frame's tokens (styles/colors_and_type.css), in every rule that styles it, on phones too.
// A new page container has to be added to one of the two lists.

/** Containers that scroll themselves: full width, the content framed by the padding. */
const SCROLLING = [".aerie-lib", ".aerie-system", ".aerie-dl", ".space", ".aerie-watch", ".follows", ".aerie-notify", ".title-page--empty", ".aerie-status-page", ".browse", ".aerie-coll", ".aerie-num"];
/** Centred blocks inside whatever scrolls. */
const CENTRED = [
  ".disc-hero-body", ".disc-sections", ".disc-results-area", ".surp-entry", ".myreq-page",
  ".title-hero-body", ".title-body", ".aerie-admin-body",
];

const rules = readdirSync("styles")
  .filter((f) => f.endsWith(".css"))
  .flatMap((f) => {
    const css = readFileSync(`styles/${f}`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    return [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ file: f, selectors, body }));
  });

/** Whether a selector styles the container itself, not something in it. */
const styles = (selector: string, name: string) => {
  const last = selector.trim().split(/\s*[\s>+~]\s*/).at(-1) ?? "";
  return last.replace(/(\[[^\]]*\]|:[\w-]+(\([^)]*\))?)/g, "").split(/(?=\.)/).includes(name);
};

/** The values of a box shorthand, not splitting inside brackets. */
const values = (value: string) => value.match(/(?:[^\s()]+(?:\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))?)+/g) ?? [];

const declarations = (body: string) =>
  body.split(";").map((d) => d.split(":")).filter((d) => d.length > 1).map(([p, ...v]) => [p.trim(), v.join(":").trim()]);

/** The left and right padding a declaration sets. */
function sides(property: string, value: string): string[] {
  const v = values(value);
  if (property === "padding") return [v[1] ?? v[0], v[3] ?? v[1] ?? v[0]];
  if (property === "padding-inline") return v;
  return /^padding-(left|right|inline-start|inline-end)$/.test(property) ? [value] : [];
}

describe.each([
  ...SCROLLING.map((name) => [name, "var(--page-side)"]),
  ...CENTRED.map((name) => [name, "var(--page-pad)"]),
])("page frame: %s", (name, side) => {
  const own = rules.filter((r) => r.selectors.split(",").some((s) => styles(s, name)));
  const all = own.flatMap((r) => declarations(r.body).map(([property, value]) => ({ file: r.file, property, value })));

  it(`takes its side padding from ${side}`, () => {
    const set = all.flatMap((d) => sides(d.property, d.value).map((s) => `${d.file}: ${s}`));
    expect(set.length).toBeGreaterThan(0);
    expect(set.filter((s) => !s.endsWith(`: ${side}`))).toEqual([]);
  });

  it("takes its maximum width from --page-max when centred, and sets none when it scrolls itself", () => {
    const widths = all.filter((d) => d.property === "max-width" || d.property === "max-inline-size").map((d) => d.value);
    expect([...new Set(widths)]).toEqual(CENTRED.includes(name) ? ["var(--page-max)"] : []);
  });
});

it("page frame: the narrow column of /status/simple starts at the frame's left edge", () => {
  const own = rules.filter((r) => r.selectors.split(",").some((s) => styles(s, ".aerie-status-column")));
  const set = own.flatMap((r) => declarations(r.body)).map(([property]) => property);
  expect(set.filter((p) => /^(margin|padding)/.test(p))).toEqual([]);
});
