import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import PressFeedback from "@/components/pwa/PressFeedback";

describe("PressFeedback", () => {
  it("listens for touches while it is on the page, without holding up scrolling", () => {
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const { unmount } = render(<PressFeedback />);
    const call = add.mock.calls.find(([type]) => type === "touchstart");
    expect(call?.[2]).toEqual({ passive: true });
    unmount();
    expect(remove).toHaveBeenCalledWith("touchstart", call?.[1]);
  });
});
