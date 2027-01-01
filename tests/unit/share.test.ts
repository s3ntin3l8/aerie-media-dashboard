import { describe, expect, it } from "vitest";
import { share } from "@/lib/data/share";

// As an answer arrives (structuredClone would make objects of another realm here).
const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

describe("share", () => {
  const before = { a: { deep: [1, 2, { x: null }] }, list: [{ id: "1", n: 1 }, { id: "2", n: 2 }], n: 1, none: null };

  it("returns the old object when nothing changed", () => {
    expect(share(before, copy(before))).toBe(before);
  });

  it("replaces only what changed, and leaves both inputs alone", () => {
    const next = copy(before);
    next.list[1].n = 3;
    const [old, asked] = [copy(before), copy(next)];
    const out = share(before, next);
    expect(out).toEqual(asked);
    expect(out).not.toBe(before);
    expect(out.a).toBe(before.a);
    expect(out.list).not.toBe(before.list);
    expect(out.list[0]).toBe(before.list[0]);
    expect(before).toEqual(old);
    expect(next).toEqual(asked);
  });

  it("finds the rows of a list by id, wherever they moved", () => {
    const out = share(before.list, [{ id: "0", n: 0 }, { id: "2", n: 2 }, { id: "1", n: 1 }]);
    expect(out.map((r) => r.id)).toEqual(["0", "2", "1"]);
    expect(out[1]).toBe(before.list[1]);
    expect(out[2]).toBe(before.list[0]);
    const less = share(before.list, [{ id: "2", n: 2 }]);
    expect(less).toHaveLength(1);
    expect(less[0]).toBe(before.list[1]);
    expect(share(before.list, [])).toEqual([]);
  });

  it("keeps the answer right when an id comes twice", () => {
    const twice = [{ id: "1", n: 1 }, { id: "1", n: 2 }];
    expect(share(twice, copy(twice))).toEqual(twice);
  });

  it("compares lists without ids by position", () => {
    const rows = [{ host: "a" }, { host: "b" }];
    const out = share(rows, [{ host: "a" }, { host: "c" }]);
    expect(out[0]).toBe(rows[0]);
    expect(out[1]).toEqual({ host: "c" });
  });

  it.each([
    [{ a: 1 }, { a: 1, b: undefined }],
    [{ a: 1, b: undefined }, { a: 1 }],
    [{ a: undefined }, { b: undefined }],
    [[1, 2], [1]],
    [[], {}],
    [null, {}],
    [{ a: [] }, { a: null }],
    [0, "0"],
  ])("tells %j and %j apart", (a, b) => {
    const out = share<unknown>(a, b);
    expect(out).toStrictEqual(b);
    expect(out).not.toBe(a);
  });

  it("gives back anything that is no plain data as it is", () => {
    const day = new Date(0);
    expect(share(new Date(0), day)).toBe(day);
    const set = new Set([1]);
    expect(share({ set: new Set([1]) }, { set }).set).toBe(set);
  });
});
