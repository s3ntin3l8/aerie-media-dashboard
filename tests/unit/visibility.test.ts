import { describe, it, expect } from "vitest";
import { isVisible, defaultVisibleToMembers } from "@/lib/visibility";

interface VisibilityRow {
  serviceId: string;
  groupName: string;
  visible: boolean;
}

const makeRow = (serviceId: string, groupName: string, visible: boolean): VisibilityRow =>
  ({ serviceId, groupName, visible });

describe("defaultVisibleToMembers", () => {
  it("returns true for stream", () => {
    expect(defaultVisibleToMembers("stream")).toBe(true);
  });
  it("returns true for request", () => {
    expect(defaultVisibleToMembers("request")).toBe(true);
  });
  it("returns false for automation", () => {
    expect(defaultVisibleToMembers("automation")).toBe(false);
  });
  it("returns false for monitor", () => {
    expect(defaultVisibleToMembers("monitor")).toBe(false);
  });
  it("returns false for infra", () => {
    expect(defaultVisibleToMembers("infra")).toBe(false);
  });
});

describe("isVisible", () => {
  const friend = { role: "user" as const, groups: ["friends"] };
  const both = { role: "user" as const, groups: ["friends", "family"] };
  const infra = { id: "svc1", cat: "infra" as const };
  const stream = { id: "svc1", cat: "stream" as const };

  it("always returns true for admin role", () => {
    expect(isVisible(infra, { role: "admin", groups: [] }, [makeRow("svc1", "friends", false)])).toBe(true);
  });

  it("follows the category default for a group without a rule", () => {
    expect(isVisible({ id: "plex", cat: "stream" }, friend, [])).toBe(true);
    expect(isVisible({ id: "gatus", cat: "infra" }, friend, [])).toBe(false);
    expect(isVisible(infra, friend, [makeRow("other-svc", "friends", true)])).toBe(false);
  });

  it("uses the group's own rule, not the one of another group", () => {
    expect(isVisible(infra, friend, [makeRow("svc1", "friends", true)])).toBe(true);
    expect(isVisible(stream, friend, [makeRow("svc1", "friends", false)])).toBe(false);
    expect(isVisible(stream, friend, [makeRow("svc1", "family", false)])).toBe(true);
    expect(isVisible(infra, friend, [makeRow("svc1", "family", true)])).toBe(false);
  });

  it("shows a service if any of the person's groups may see it", () => {
    expect(isVisible(infra, both, [makeRow("svc1", "friends", false), makeRow("svc1", "family", true)])).toBe(true);
    expect(isVisible(stream, both, [makeRow("svc1", "friends", false), makeRow("svc1", "family", false)])).toBe(false);
    // One group hides it, the other has no rule: its default (visible) counts.
    expect(isVisible(stream, both, [makeRow("svc1", "friends", false)])).toBe(true);
  });

  it("shows nothing to someone with no group", () => {
    expect(isVisible(stream, { role: "user", groups: [] }, [makeRow("svc1", "friends", true)])).toBe(false);
  });
});
