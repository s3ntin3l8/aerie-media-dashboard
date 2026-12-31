import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { actionWords } from "@/lib/admin/actionWords";

vi.mock("@/lib/integrations/clients/overseerr", () => ({ peekEnrichedTitle: vi.fn((type: string) => (type === "tv" ? "A show" : undefined)) }));
vi.mock("@/lib/integrations/clients/overseerr-issues", () => ({ peekIssueTitle: vi.fn(() => "From reports") }));

import { knownTitle } from "@/lib/integrations/clients/knownTitle";
import { ACTIVITY } from "../../scripts/demo/activity.mjs";

describe("actionWords", () => {
  it("has words for every action written out next to a log call", () => {
    const sources = ["app", "lib"].flatMap((root) =>
      readdirSync(root, { recursive: true, encoding: "utf8" })
        .filter((f) => /\.ts$/.test(f))
        .map((f) => readFileSync(`${root}/${f}`, "utf8"))
        .filter((text) => text.includes("runOperation")),
    );
    const literals = sources.flatMap((text) => [...text.matchAll(/(?:\baction: |\boperation\(|\brun\(\{ action: )"([A-Z][^"]+)"/g)].map((m) => m[1]));
    expect(literals.length).toBeGreaterThan(20);
    expect(literals.filter((action) => actionWords(action) === action)).toEqual([]);
  });

  it("has words for the actions that are put together at run time", () => {
    const built = [
      "approve request", "decline request", // `${action} request`
      "Close report", "Reopen report",
      "Block download", "Remove download", "Pause download", "Resume download",
      "Start monitoring", "Stop monitoring", "Change quality profile", "Search", // lib/media/bulk.ts
      "Refresh metadata", "Scan library",
      "Approve requests automatically", "Require an OK for requests",
      "Remove and delete files", "Remove, keep files",
      "Tell everyone", "Change announcement", "End announcement",
    ];
    expect(built.filter((action) => actionWords(action) === action)).toEqual([]);
  });

  it("has words for the demo's entries, and keeps an unknown action as saved", () => {
    for (const { action } of ACTIVITY) expect(actionWords(action)).not.toBe(action);
    expect(actionWords("Something new")).toBe("Something new");
    expect(actionWords("constructor")).toBe("constructor");
  });
});

describe("knownTitle", () => {
  it("takes what a list has read, then what the reports have", () => {
    expect(knownTitle("series", 5)).toBe("A show");
    expect(knownTitle("movie", 5)).toBe("From reports");
    expect(knownTitle("movie", undefined)).toBeUndefined();
  });
});
