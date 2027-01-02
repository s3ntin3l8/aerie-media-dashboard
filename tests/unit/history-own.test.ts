import { describe, it, expect, vi, beforeEach } from "vitest";

// /api/history without `streams` read: a person's own entries, by account id and never by name.
const links = vi.hoisted(() => ({ rows: [] as unknown[], fail: false }));
vi.mock("@/lib/db/bootstrap", () => ({ ensureDb: vi.fn(async () => {}) }));
vi.mock("@/lib/db/client", () => ({
  schema: { accountLinks: {} },
  db: {
    select: () => ({
      from: async () => {
        if (links.fail) throw new Error("db down");
        return links.rows;
      },
    }),
  },
}));
vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: { email: "sam@example.com" } })) }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/integrations/registry", () => ({ getMembers: vi.fn() }));
vi.mock("@/lib/integrations/clients", () => ({ tautulliStreamHistory: vi.fn(), tautulliUsers: vi.fn() }));

import { auth } from "@/auth";
import { getSessionUser } from "@/lib/session";
import { getMembers } from "@/lib/integrations/registry";
import { tautulliStreamHistory, tautulliUsers } from "@/lib/integrations/clients";
import { GET } from "@/app/api/history/route";
import { NO_LEVELS } from "@/lib/auth/sections";

type Member = { id: string; email: string };
const me: Member = { id: "sam-1", email: "sam@example.com" };
const namesake: Member = { id: "sam-2", email: "other.sam@example.com" };
// Every entry carries the same name, which is also the portal name and the e-mail prefix.
const entry = (id: number, userId: number | undefined) =>
  ({ id, title: `t${id}`, kind: "movie", user: "sam", userId, started: 1, duration: 2, watchedStatus: 1 });

function signIn(member: Member) {
  vi.mocked(getSessionUser).mockResolvedValue({ ...member, name: "sam", role: "user", groups: [], levels: { ...NO_LEVELS } });
}
async function ids(): Promise<number[]> {
  const res = await GET(new Request("http://aerie.example/api"));
  expect(res.status).toBe(200);
  const { history } = (await res.json()) as { history: Record<string, unknown>[] };
  for (const h of history) expect(h).not.toHaveProperty("userId");
  return history.map((h) => h.id as number);
}

beforeEach(() => {
  vi.clearAllMocks();
  links.rows = [];
  links.fail = false;
  signIn(me);
  vi.mocked(getMembers).mockResolvedValue([me, namesake] as never);
  vi.mocked(tautulliStreamHistory).mockResolvedValue([entry(1, 7), entry(2, 8), entry(3, undefined)] as never);
  vi.mocked(tautulliUsers).mockResolvedValue([
    { userId: "7", email: "SAM@example.com", friendlyName: "sam" },
    { userId: "8", email: "other.sam@example.com", friendlyName: "sam" },
  ]);
});

describe("GET /api/history without `streams` read", () => {
  it("401s someone not signed in", async () => {
    vi.mocked(auth).mockResolvedValueOnce(null as never);
    expect((await GET(new Request("http://aerie.example/api"))).status).toBe(401);
    expect(tautulliStreamHistory).not.toHaveBeenCalled();
  });

  it("tells two accounts with the same name apart", async () => {
    expect(await ids()).toEqual([1]);
    signIn(namesake);
    expect(await ids()).toEqual([2]);
  });

  it("follows a link made by hand", async () => {
    links.rows = [{ portalUserId: me.id, plexUserId: null, tautulliUserId: "8", jellyfinUserId: null }];
    expect(await ids()).toEqual([2]);
  });

  it("gives nothing to an account without an e-mail address, whatever its name", async () => {
    signIn({ id: "sam-3", email: "" });
    vi.mocked(getMembers).mockResolvedValue([{ id: "sam-3", email: "" }] as never);
    vi.mocked(tautulliUsers).mockResolvedValue([{ userId: "7", friendlyName: "sam" }]);
    expect(await ids()).toEqual([]);
  });

  it("gives nothing when two portal accounts share the e-mail address", async () => {
    vi.mocked(getMembers).mockResolvedValue([me, { id: "sam-4", email: me.email }] as never);
    expect(await ids()).toEqual([]);
  });

  it("gives nothing when two media accounts share the e-mail address", async () => {
    vi.mocked(tautulliUsers).mockResolvedValue([{ userId: "7", email: me.email }, { userId: "8", email: me.email }]);
    expect(await ids()).toEqual([]);
  });

  it("gives nothing when the account links can't be read", async () => {
    links.fail = true;
    expect(await ids()).toEqual([]);
  });

  it("gives nothing when the user list can't be read, linked or not", async () => {
    links.rows = [{ portalUserId: me.id, plexUserId: "7", tautulliUserId: null, jellyfinUserId: null }];
    vi.mocked(tautulliUsers).mockRejectedValue(new Error("down"));
    expect(await ids()).toEqual([]);
  });

  it("is an empty list when the history can't be read", async () => {
    vi.mocked(tautulliStreamHistory).mockRejectedValue(new Error("down"));
    expect(await ids()).toEqual([]);
  });
});
