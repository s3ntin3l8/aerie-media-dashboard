import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const read = (file: string) => readFileSync(file, "utf8");

describe("dialog backdrop", () => {
  it("is dark in both themes", () => {
    const values = [...read("styles/colors_and_type.css").matchAll(/--scrim:\s*rgb\((\d+) (\d+) (\d+) \//g)];
    expect(values).toHaveLength(2);
    for (const [, ...rgb] of values) for (const channel of rgb) expect(Number(channel)).toBeLessThan(32);
  });

  it.each(["styles/shell.css", "components/portal/CommandPalette.tsx", "components/modals/ModalShell.tsx"])("%s uses it", (file) => {
    expect(read(file)).toContain("var(--scrim)");
    // --inverse-surface is light in the dark theme, which made the backdrop grey.
    expect(read(file)).not.toContain("--inverse-surface");
  });
});
