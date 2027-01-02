// Trailer, cast and makers as they are taken from Overseerr's answer.
import { describe, it, expect } from "vitest";
import { extrasOf } from "@/lib/media/titleExtras";

const video = (type: string, key: string, site = "YouTube") => ({ site, type, key, url: "https://evil.example/watch" });

describe("extrasOf: the trailer", () => {
  const trailer = (...videos: ReturnType<typeof video>[]) => extrasOf("movie", { relatedVideos: videos }).trailer;

  it("takes a trailer before an earlier teaser, and a teaser when there is no trailer", () => {
    expect(trailer(video("Teaser", "teaser-1"), video("Trailer", "trailer-1"), video("Trailer", "trailer-2"))).toBe(
      "https://www.youtube.com/watch?v=trailer-1",
    );
    expect(trailer(video("Clip", "clip-001"), video("Teaser", "teaser-1"))).toBe("https://www.youtube.com/watch?v=teaser-1");
  });

  it("gives none for a strange key, another site or another kind of video", () => {
    for (const bad of [
      video("Trailer", "abc"),
      video("Trailer", "abcdef&list=x"),
      video("Trailer", "../../abcdef"),
      video("Trailer", "a".repeat(21)),
      video("Trailer", "vimeo-01", "Vimeo"),
      video("Featurette", "feature-1"),
    ]) {
      expect(extrasOf("movie", { relatedVideos: [bad] })).toEqual({});
    }
  });

  it("never passes on the address Overseerr sends", () => {
    expect(JSON.stringify(extrasOf("movie", { relatedVideos: [video("Trailer", "trailer-1")] }))).not.toContain("evil");
  });
});

describe("extrasOf: the people", () => {
  it("has the first eight by order, with role and a small picture through Aerie", () => {
    const cast = Array.from({ length: 11 }, (_, i) => ({ name: `P${i}`, character: `R${i}`, order: i })).reverse();
    cast.push({ name: "Last", character: "", order: undefined as unknown as number });
    const got = extrasOf("movie", { credits: { cast: [...cast, { name: "", character: "x", order: 0 }] } }).cast!;
    expect(got.map((c) => c.name)).toEqual(["P0", "P1", "P2", "P3", "P4", "P5", "P6", "P7"]);
    expect(got[0]).toEqual({ name: "P0", role: "R0" });
    expect(extrasOf("movie", { credits: { cast: [{ name: "A", profilePath: "/a.jpg" }] } }).cast).toEqual([
      { name: "A", art: "/api/artwork?svc=overseerr&kind=profile&ref=%2Fa.jpg" },
    ]);
  });

  it("names at most three directors of a movie, and the creators of a series", () => {
    const media = {
      credits: { crew: ["A", "B", "A", "C", "D"].map((name) => ({ name, job: "Director" })).concat({ name: "W", job: "Writer" }) },
      createdBy: [{ name: "Maker" }, {}],
    };
    expect(extrasOf("movie", media).by).toEqual(["A", "B", "C"]);
    expect(extrasOf("series", media).by).toEqual(["Maker"]);
  });

  it("sets nothing for a title without credits", () => {
    expect(extrasOf("movie", {})).toEqual({});
    expect(extrasOf("series", { credits: { cast: [], crew: [] }, createdBy: [], relatedVideos: [] })).toEqual({});
  });
});
