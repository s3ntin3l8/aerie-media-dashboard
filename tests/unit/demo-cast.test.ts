// The demo's people: a wrong id in the catalogue would drop a title's cast without a word.
import { describe, it, expect } from "vitest";
import { CATALOG, CREDITS, titleById } from "../../scripts/demo/catalog.mjs";
import { withCast } from "../../scripts/demo/cast.mjs";

describe("demo trailer and cast", () => {
  it("has a trailer and eight people for the movie 9104 and the series 79201", () => {
    for (const id of [9104, 9201]) {
      const answer = withCast({}, titleById(id)!) as { relatedVideos: unknown[]; credits: { cast: unknown[] } };
      expect(answer.relatedVideos).toHaveLength(1);
      expect(answer.credits.cast).toHaveLength(8);
    }
    for (const id of Object.keys(CREDITS)) expect(CATALOG.some((t) => t.tmdbId === Number(id))).toBe(true);
  });
});
