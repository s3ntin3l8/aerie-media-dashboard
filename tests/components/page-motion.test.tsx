// A new page fades in, progress bars move with a transform, and an opened part grows.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import React from "react";
import { PAGE_FADE_MS, usePageFade } from "@/components/hooks/usePageFade";
import { ProgressBar } from "@/components/primitives";
import { Unfold } from "@/components/Unfold";
import { withMotion } from "../motion";

const animate = vi.fn();

beforeEach(() => {
  withMotion();
  HTMLElement.prototype.animate = animate as unknown as typeof HTMLElement.prototype.animate;
});

afterEach(() => {
  vi.unstubAllGlobals();
  animate.mockReset();
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).animate;
});

function Page({ path, still = false }: { path: string; still?: boolean }) {
  return <div ref={usePageFade(path, still)}>{path}</div>;
}

describe("usePageFade", () => {
  it("fades the next page in, but neither the first one nor the same one again", () => {
    const view = render(<Page path="/" />);
    view.rerender(<Page path="/" />);
    expect(animate).not.toHaveBeenCalled();
    view.rerender(<Page path="/library" />);
    expect(animate).toHaveBeenCalledExactlyOnceWith([{ opacity: 0 }, { opacity: 1 }], { duration: PAGE_FADE_MS, easing: "ease-out" });
  });

  it("keeps the page's box, so nothing in it is mounted anew", () => {
    const view = render(<Page path="/" />);
    const box = view.container.firstChild;
    view.rerender(<Page path="/system" />);
    expect(view.container.firstChild).toBe(box);
  });

  it("leaves an embedded app alone", () => {
    const view = render(<Page path="/" />);
    view.rerender(<Page path="/s/plex" still />);
    expect(animate).not.toHaveBeenCalled();
  });

  it("does nothing with reduced motion", () => {
    vi.unstubAllGlobals();
    const view = render(<Page path="/" />);
    view.rerender(<Page path="/library" />);
    expect(animate).not.toHaveBeenCalled();
  });
});

describe("ProgressBar", () => {
  const fill = (c: HTMLElement) => c.firstElementChild!.firstElementChild as HTMLElement;

  it("moves a full-width fill to its value instead of changing its width", () => {
    const view = render(<ProgressBar pct={30} />);
    expect(fill(view.container).style.transform).toBe("translateX(-70%)");
    expect(fill(view.container).style.transition).toContain("transform");
    view.rerender(<ProgressBar pct={140} />);
    expect(fill(view.container).style.transform).toBe("translateX(0%)");
    expect(fill(view.container).style.width).toBe("100%");
  });
});

describe("Unfold", () => {
  it("clips what it holds only until it has grown", () => {
    const view = render(
      <Unfold>
        <p>Inside</p>
      </Unfold>,
    );
    const box = view.container.firstElementChild!;
    // jsdom has no animation events, so React listens for the prefixed name.
    const end = (el: Element) => fireEvent(el, new Event("webkitAnimationEnd", { bubbles: true }));
    // The end of something inside is not the end of the growing.
    end(view.getByText("Inside"));
    expect(box).not.toHaveAttribute("data-grown");
    end(box);
    expect(box).toHaveAttribute("data-grown");
  });
});
