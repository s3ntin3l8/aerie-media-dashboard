// The demo's fake Plex (scripts/demo/plex.mjs), read by the real client over real HTTP.
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mockClientsRegistry, mockEnv } from "./clientsMocks";

const demo = vi.hoisted(() => ({ url: "" }));
vi.mock("@/lib/integrations/registry", () => ({ ...mockClientsRegistry(), getServiceConfigs: vi.fn() }));
vi.mock("@/lib/env", () => mockEnv());

import { getServiceCredentials } from "@/lib/integrations/registry";
import {
  plexAnalyzeSection, plexButlerTasks, plexCleanBundles, plexEmptyTrash, plexOptimizeDb, plexRunButlerTask, plexScanSection, plexSections,
} from "@/lib/integrations/clients";
import { startUpstream } from "../../scripts/demo/upstream.mjs";
import { LIBRARIES } from "../../scripts/demo/catalog.mjs";

let upstream: { url: string; close: () => Promise<void> };

beforeAll(async () => {
  upstream = await startUpstream({ port: 0 });
  demo.url = upstream.url;
  vi.mocked(getServiceCredentials).mockImplementation(async (id: string) => ({ baseUrl: `${demo.url}/${id}`, apiKey: "demo", insecureTls: false }) as never);
});
afterAll(() => upstream.close());

describe("the demo's Plex", () => {
  it("serves the catalogue's libraries, one of them being scanned", async () => {
    const sections = await plexSections();
    expect(sections.map((s) => [s.title, s.type, s.refreshing])).toEqual([
      [LIBRARIES.movies.name, "movie", false],
      [LIBRARIES.shows.name, "show", true],
      [LIBRARIES.music.name, "artist", false],
    ]);
  });

  it("serves the scheduled tasks, one turned off", async () => {
    const tasks = await plexButlerTasks();
    expect(tasks.filter((t) => !t.enabled).map((t) => t.title)).toEqual(["Deep analysis of new media"]);
  });

  it("accepts every action the client sends", async () => {
    await expect(Promise.all([
      plexScanSection("1"), plexScanSection("1", true), plexAnalyzeSection("2"), plexEmptyTrash(), plexCleanBundles(), plexOptimizeDb(),
      plexRunButlerTask("BackupDatabase"),
    ])).resolves.toBeDefined();
  });

  it("answers the version probe, and nothing it doesn't know", async () => {
    const identity = await fetch(`${demo.url}/plex/identity`);
    expect(await identity.json()).toEqual({ MediaContainer: { version: "1.42.1" } });
    expect((await fetch(`${demo.url}/plex/nothing`)).status).toBe(404);
  });
});
