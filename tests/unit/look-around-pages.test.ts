import { describe, it, expect, vi, beforeEach } from "vitest";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";

// Who may open the pages for looking around, and which addresses lead to one.
const getSessionUser = vi.fn();
vi.mock("@/lib/session", () => ({ getSessionUser: () => getSessionUser() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/components/views/Collection", () => ({ Collection: () => null }));
vi.mock("@/components/views/discover/BrowsePage", () => ({ GenrePage: () => null, SoonPage: () => null }));

import CollectionRoute from "@/app/(portal)/library/collection/[id]/page";
import GenreRoute from "@/app/(portal)/discover/genre/[kind]/[id]/page";
import SoonRoute from "@/app/(portal)/discover/soon/page";

const as = (over: Partial<SectionLevels>) => getSessionUser.mockResolvedValue({ id: "u1", role: "user", levels: { ...NO_LEVELS, ...over } });
const collection = (id: string) => CollectionRoute({ params: Promise.resolve({ id }) });
const genre = (kind: string, id: string) => GenreRoute({ params: Promise.resolve({ kind, id }) });
const soon = (kind?: string | string[]) => SoonRoute({ searchParams: Promise.resolve({ kind }) });

beforeEach(() => vi.clearAllMocks());

describe("a collection's page", () => {
  it("needs library read", async () => {
    as({ requests: "write" });
    await expect(collection("600")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("opens for a plain number only", async () => {
    as({ library: "read" });
    await expect(collection("600")).resolves.toMatchObject({ props: { id: 600 } });
    for (const id of ["abc", "0", "6.5"]) await expect(collection(id)).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

describe("the genre and out soon pages", () => {
  it("need requests read", async () => {
    as({ library: "write" });
    await expect(genre("movie", "9648")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(soon()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("open a genre of either kind, and nothing else", async () => {
    as({ requests: "read" });
    await expect(genre("movie", "9648")).resolves.toMatchObject({ props: { kind: "movie", id: 9648 } });
    await expect(genre("series", "18")).resolves.toMatchObject({ props: { kind: "series", id: 18 } });
    for (const [kind, id] of [["music", "18"], ["movie", "x"], ["movie", "12345678"]]) await expect(genre(kind, id)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("show movies unless series are asked for", async () => {
    as({ requests: "read" });
    await expect(soon("series")).resolves.toMatchObject({ props: { kind: "series" } });
    for (const kind of [undefined, "other", ["series", "movie"]]) await expect(soon(kind)).resolves.toMatchObject({ props: { kind: "movie" } });
  });
});
