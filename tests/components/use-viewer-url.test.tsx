import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const portal = vi.hoisted(() => ({ value: { realRole: "admin", role: "admin" } }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => portal.value }));

import { useViewerUrl } from "@/components/hooks/useViewerUrl";

it("asks as a friend only while an admin previews", () => {
  const { result, rerender } = renderHook(() => useViewerUrl());
  const before = result.current;
  expect(before("/api/library")).toBe("/api/library");
  rerender();
  expect(result.current).toBe(before);

  portal.value = { realRole: "admin", role: "user" };
  rerender();
  expect(result.current("/api/library")).toBe("/api/library?as=friend");
  expect(result.current("/api/library?q=a")).toBe("/api/library?q=a&as=friend");

  portal.value = { realRole: "user", role: "user" };
  rerender();
  expect(result.current("/api/library")).toBe("/api/library");
});
