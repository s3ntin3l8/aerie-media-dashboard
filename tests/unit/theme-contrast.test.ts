import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";

// Guardrail from the 2026-10 portal UI/UX audit: the accent/status tokens are used as text on a
// 12-13% tint of themselves (pills, badges), over the page surfaces. axe only sees what a capture
// renders, so this checks the real token values in both themes against WCAG AA (4.5:1).

const css = readFileSync("styles/colors_and_type.css", "utf8");
const lightBlock = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")));
// The dark theme block is the second block that defines --surface.
const darkStart = css.indexOf("--surface:", css.indexOf("--surface:") + 1);
const darkBlock = css.slice(css.lastIndexOf("{", darkStart), css.indexOf("}", darkStart));

const tokens = (block: string) =>
  Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})\b/g)].map((m) => [m[1], m[2]]));
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (hex: string) => {
  const [r, g, b] = channels(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const tint = (fg: string, bg: string, p: number) => {
  const f = channels(fg), g = channels(bg);
  return "#" + f.map((v, i) => Math.round(v * p + g[i] * (1 - p)).toString(16).padStart(2, "0")).join("");
};

// `--near` is deliberately absent: nothing renders text in it, so it has no contrast requirement.
const ACCENTS = ["--originator-court", "--originator-opposing", "--originator-own", "--originator-third-party", "--originator-unknown", "--amber", "--warning", "--critical", "--primary"];
const SURFACES = ["--surface", "--surface-container", "--surface-container-lowest"];

describe.each([
  ["light", tokens(lightBlock)],
  ["dark", tokens(darkBlock)],
])("%s theme accent contrast", (_name, t) => {
  it("parsed the theme's surface and accent tokens", () => {
    for (const surface of SURFACES) expect(t[surface], surface).toMatch(/^#[0-9a-f]{6}$/i);
    expect(t["--primary"]).toMatch(/^#[0-9a-f]{6}$/i);
  });

  for (const accent of ACCENTS) {
    it(`${accent} reads on its own 13% tint over every surface`, () => {
      // A renamed or dropped token must fail here, not silently skip its contrast check.
      expect(t[accent], `${accent} must be a plain hex in this theme`).toMatch(/^#[0-9a-f]{6}$/i);
      for (const surface of SURFACES) {
        const bg = tint(t[accent], t[surface], 0.13);
        expect(ratio(t[accent], bg), `${accent} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

// Focus ring (audit #277): WCAG 1.4.11 wants >= 3:1 for the indicator against what it sits on.
describe.each([
  ["light", tokens(lightBlock)],
  ["dark", tokens(darkBlock)],
])("%s theme focus ring", (_name, t) => {
  for (const surface of SURFACES) {
    it(`--primary outline reads on ${surface}`, () => {
      expect(ratio(t["--primary"], t[surface])).toBeGreaterThanOrEqual(3);
    });
  }
});

describe("motion and focus rules in components.css", () => {
  const components = readFileSync("styles/components.css", "utf8");
  const motion = readFileSync("styles/motion.css", "utf8");

  it("has a prefers-reduced-motion block that stops animations and transitions", () => {
    const m = components.match(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/);
    expect(m, "missing @media (prefers-reduced-motion: reduce)").not.toBeNull();
    expect(m![1]).toMatch(/animation-duration:[^;]*!important/);
    expect(m![1]).toMatch(/animation-iteration-count:\s*1\s*!important/);
    expect(m![1]).toMatch(/transition-duration:[^;]*!important/);
  });

  it("defines @keyframes only in motion.css, which is loaded app-wide like the reduced-motion block", () => {
    const sheets = [...readdirSync("styles").filter((f) => f.endsWith(".css")).map((f) => `styles/${f}`), "app/globals.css"];
    const withKeyframes = sheets.filter((f) => /@keyframes\s/.test(readFileSync(f, "utf8")));
    expect(withKeyframes.sort()).toEqual(["styles/motion.css"]);
    expect(readFileSync("app/layout.tsx", "utf8")).toContain('import "../styles/motion.css";');
  });

  it("writes no duration or curve out: they are tokens, except for what runs without end", () => {
    const files = ["app", "components", "styles"].flatMap((dir) =>
      readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => /\.(tsx|css)$/.test(f)).map((f) => `${dir}/${f}`));
    const written = files.flatMap((f) =>
      readFileSync(f, "utf8").split("\n")
        .filter((line) => /(transition|animation):/.test(line) && !line.includes("infinite") && /[\d.]m?s\b|cubic-bezier/.test(line.slice(line.search(/(transition|animation):/))))
        .map((line) => `${f}: ${line.trim()}`));
    expect(written).toEqual([]);
  });

  it("the placeholders' shimmer moves only the background", () => {
    const shimmer = motion.match(/@keyframes aerieShimmer \{(.*)\}/)![1];
    expect([...shimmer.matchAll(/([\w-]+):/g)].map((m) => m[1])).toEqual(["background-position", "background-position"]);
  });

  it("every animation name used inline in components is a defined @keyframes", () => {
    const defined = new Set([...motion.matchAll(/@keyframes\s+(\w+)/g)].map((x) => x[1]));
    const used = new Set<string>();
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = `${dir}/${e.name}`;
        if (e.isDirectory()) walk(p);
        else if (/\.tsx$/.test(e.name))
          // Line-based, with flat patterns (no nested quantifiers), to stay linear-time.
          for (const line of readFileSync(p, "utf8").split("\n"))
            if (line.includes("animation:"))
              // The first token of each quoted/template shorthand after `animation:` is the keyframes name
              // (`"none"` has no trailing space, so it never matches).
              for (const m of line.slice(line.indexOf("animation:")).matchAll(/[`"']([A-Za-z][\w-]*)\s/g)) used.add(m[1]);
      }
    };
    walk("components");
    for (const n of ["aeriePulse", "aerieEq", "aerieSpin", "modalIn"]) expect(used.has(n), `${n} not found in components`).toBe(true);
    expect(used.size).toBeGreaterThanOrEqual(4); // the scan must actually find the inline animations
    for (const n of used) expect(defined.has(n), `unknown @keyframes ${n}`).toBe(true);
  });

  it("has one shared :focus-visible outline rule for non-button controls", () => {
    expect(components).toMatch(/:where\([^{]*\[role="tab"\][^{]*:focus-visible\s*\{\s*outline:\s*2px solid var\(--primary\)/);
  });
});
