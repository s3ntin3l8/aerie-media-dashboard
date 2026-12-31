// The demo's stuck download can be imported: listed, commanded, and then gone from the queue.
import { describe, it, expect } from "vitest";
import { createImports } from "../../scripts/demo/imports.mjs";

describe("demo imports", () => {
  it("lists the files and takes the download out of the queue once imported", () => {
    const imports = createImports();
    const files = imports.read("sonarr", "api/v3/manualimport", new URLSearchParams({ downloadId: "demo-9209" }))!;
    expect(files.map((f) => f.relativePath)).toHaveLength(2);
    expect(imports.read("sonarr", "api/v3/manualimport", new URLSearchParams({ downloadId: "other" }))).toEqual([]);
    expect(imports.read("sonarr", "api/v3/queue", new URLSearchParams())).toBeUndefined();

    const queue = { records: [{ downloadId: "demo-9209" }, { downloadId: "demo-1" }], totalRecords: 2 };
    imports.command("sonarr", { name: "EpisodeSearch" });
    expect(imports.apply("sonarr", "api/v3/queue", queue)).toBe(queue);
    imports.command("sonarr", { name: "ManualImport", files: [{ downloadId: "demo-9209" }] });
    expect(imports.apply("sonarr", "api/v3/queue", queue)).toEqual({ records: [{ downloadId: "demo-1" }], totalRecords: 1 });
  });
});

it("knows the episode of the other stuck downloads of that season", () => {
  const imports = createImports();
  const [file, ...rest] = imports.read("sonarr", "api/v3/manualimport", new URLSearchParams({ downloadId: "demo-9209-e3" }))!;
  expect(rest).toEqual([]);
  expect(file.episodes).toEqual([expect.objectContaining({ seasonNumber: 1, episodeNumber: 3 })]);
  expect(file.relativePath).toContain("S01E03");
});
