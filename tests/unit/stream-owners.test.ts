import { describe, it, expect, vi, beforeEach } from "vitest";

const links = vi.hoisted(() => ({ rows: [] as unknown[], fail: false, reads: 0 }));
vi.mock("@/lib/db/bootstrap", () => ({ ensureDb: vi.fn(async () => {}) }));
vi.mock("@/lib/db/client", () => ({
  schema: { accountLinks: {} },
  db: {
    select: () => ({
      from: async () => {
        links.reads++;
        if (links.fail) throw new Error("db down");
        return links.rows;
      },
    }),
  },
}));

import { matchStreamOwners, withStreamOwners, type AccountLink } from "@/lib/data/streamOwners";
import type { NowPlaying } from "@/lib/types";

const stream = (sourceUserId: string | undefined, src = "plex", user = "Sam") =>
  ({ id: `s-${sourceUserId}`, src, user, sourceUserId }) as NowPlaying;
const link = (portalUserId: string, over: Partial<AccountLink> = {}): AccountLink => ({
  portalUserId, plexUserId: null, tautulliUserId: null, jellyfinUserId: null, ...over,
});
const members = [{ id: "ada", email: "Ada@Example.com" }, { id: "milo", email: "milo@example.com" }];
const plexUsers = [{ userId: "7", email: " ada@example.COM " }, { userId: "8", email: "milo@example.com" }];
const owner = (s: NowPlaying, m = members, p: { userId?: string; email?: string }[] = plexUsers, l: AccountLink[] | null = []) =>
  matchStreamOwners([s], m, p, l)[0].portalUser;

describe("matchStreamOwners", () => {
  it("matches by the e-mail Tautulli has for the account, ignoring case", () => {
    expect(owner(stream("7"))).toBe("ada");
  });

  it.each(["tautulliUserId", "plexUserId"] as const)("takes a link by %s before the e-mail", (column) => {
    expect(owner(stream("7"), members, plexUsers, [link("milo", { [column]: "7" })])).toBe("milo");
  });

  it("does not match by e-mail someone who is linked to another Plex account", () => {
    expect(owner(stream("7"), members, plexUsers, [link("ada", { tautulliUserId: "99" })])).toBeUndefined();
    // A link for another source says nothing about Plex.
    expect(owner(stream("7"), members, plexUsers, [link("ada", { jellyfinUserId: "99" })])).toBe("ada");
  });

  it("matches nothing when two accounts are linked to the same id", () => {
    expect(owner(stream("7"), members, plexUsers, [link("ada", { plexUserId: "7" }), link("milo", { tautulliUserId: "7" })])).toBeUndefined();
  });

  it("never uses names: two accounts called the same are told apart by id alone", () => {
    const twins = [{ id: "sam-1", email: "one@x" }, { id: "sam-2", email: "two@x" }];
    const users = [{ userId: "1", email: "one@x" }, { userId: "2", email: "two@x" }];
    expect(matchStreamOwners([stream("1"), stream("2")], twins, users, []).map((s) => s.portalUser)).toEqual(["sam-1", "sam-2"]);
    expect(owner(stream("3", "plex", "sam-1"), twins, users)).toBeUndefined();
  });

  it("matches nothing without an e-mail on either side", () => {
    expect(owner(stream("7"), members, [{ userId: "7" }])).toBeUndefined();
    expect(owner(stream("7"), [{ id: "ada", email: "" }], [{ userId: "7", email: "" }])).toBeUndefined();
    expect(owner(stream("7"), members, [])).toBeUndefined();
  });

  it("matches nothing on an ambiguous e-mail", () => {
    expect(owner(stream("7"), [...members, { id: "ada-2", email: "ada@example.com" }])).toBeUndefined();
    expect(owner(stream("7"), members, [...plexUsers, { userId: "9", email: "ada@example.com" }])).toBeUndefined();
  });

  it("matches a Jellyfin stream only by its link, never through the Plex accounts", () => {
    expect(owner(stream("AB12", "jellyfin"), members, plexUsers, [link("milo", { jellyfinUserId: "ab12" })])).toBe("milo");
    expect(owner(stream("7", "jellyfin"))).toBeUndefined();
    expect(owner(stream("7", "jellyfin"), members, plexUsers, [link("milo", { plexUserId: "7" })])).toBeUndefined();
  });

  it("leaves a stream without an account id, and everything when links are unreadable, unowned", () => {
    expect(owner(stream(undefined), members, [{ email: "ada@example.com" }])).toBeUndefined();
    expect(owner(stream("7"), members, plexUsers, null)).toBeUndefined();
  });
});

describe("withStreamOwners", () => {
  beforeEach(() => Object.assign(links, { rows: [], fail: false, reads: 0 }));

  it("reads the links only when a stream has an account id", async () => {
    await withStreamOwners([stream(undefined)], members, plexUsers);
    expect(links.reads).toBe(0);
    links.rows = [link("milo", { plexUserId: "7" })];
    expect((await withStreamOwners([stream("7")], members, plexUsers))[0].portalUser).toBe("milo");
    expect(links.reads).toBe(1);
  });

  it("owns nothing when the links can't be read", async () => {
    links.fail = true;
    expect((await withStreamOwners([stream("7")], members, plexUsers))[0].portalUser).toBeUndefined();
  });
});
