import { describe, it, expect } from "vitest";
import { applyOrder, moveTo } from "@/lib/favorites";
import { onAppReload, reloadApp } from "@/components/portal/appReload";

describe("pinned order", () => {
  it("moves one id, clamped to the list", () => {
    expect(moveTo(["a", "b", "c"], "a", 1)).toEqual(["b", "a", "c"]);
    expect(moveTo(["a", "b", "c"], "c", -3)).toEqual(["c", "a", "b"]);
    expect(moveTo(["a", "b"], "a", 9)).toEqual(["b", "a"]);
    expect(moveTo(["a"], "x", 0)).toEqual(["a"]);
  });

  it("leaves the ids it wasn't told about where they are", () => {
    expect(applyOrder(["a", "x", "b", "c"], ["c", "a", "b"])).toEqual(["c", "x", "a", "b"]);
    expect(applyOrder(["a"], ["a", "new"])).toEqual(["a"]);
  });
});

describe("app reload registry", () => {
  it("reaches the view that is mounted, and only that one", () => {
    let first = 0;
    let second = 0;
    const off = onAppReload("a", () => first++);
    const offNew = onAppReload("a", () => second++);
    off(); // an older view leaving must not take the newer one with it
    reloadApp("a");
    offNew();
    reloadApp("a");
    expect([first, second]).toEqual([0, 1]);
  });
});
