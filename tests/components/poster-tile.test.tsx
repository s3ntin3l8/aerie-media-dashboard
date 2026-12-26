import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { PosterTile } from "@/components/primitives";

describe("PosterTile", () => {
  it("reserves its space and loads the image lazily", () => {
    const { container } = render(<PosterTile title="Dune" w={76} art="/a.jpg" />);
    expect(container.firstElementChild).toHaveStyle({ width: "76px", height: "114px" });
    expect(screen.getByRole("img", { name: "Dune" })).toHaveAttribute("loading", "lazy");
    expect(screen.queryByText("Dune")).not.toBeInTheDocument();
  });

  it("shows a tile with the title when there is no image", () => {
    render(<PosterTile title="Dune" w={76} />);
    expect(screen.getByText("Dune")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("shows the tile with the title when the image fails, and retries a new one", () => {
    const { rerender } = render(<PosterTile title="Dune" w={76} art="/a.jpg" />);
    fireEvent.error(screen.getByRole("img", { name: "Dune" }));
    expect(screen.queryByRole("img", { name: "Dune" })).not.toBeInTheDocument();
    expect(screen.getByText("Dune")).toBeInTheDocument();
    rerender(<PosterTile title="Dune" w={76} art="/b.jpg" />);
    expect(screen.getByRole("img", { name: "Dune" })).toHaveAttribute("src", "/b.jpg");
  });

  it("asks again for an image that failed before React was listening", () => {
    const complete = vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
    const set = vi.spyOn(HTMLImageElement.prototype, "setAttribute");
    render(<PosterTile title="Dune" w={76} art="/a.jpg" />);
    expect(set.mock.calls.filter(([name, value]) => name === "src" && value === "/a.jpg").length).toBeGreaterThan(1);
    complete.mockRestore();
    set.mockRestore();
  });

  it("keeps a tiny thumbnail to a hover title", () => {
    render(<PosterTile title="Dune" w={32} />);
    expect(screen.queryByText("Dune")).not.toBeInTheDocument();
    expect(screen.getByTitle("Dune")).toBeInTheDocument();
  });

  it("writes the title and extra lines below the picture", () => {
    render(<PosterTile title="Dune" w={76} art="/a.jpg" showTitle><span>2024</span></PosterTile>);
    const img = screen.getByRole("img", { name: "Dune" });
    const caption = screen.getByText("Dune");
    expect(img.compareDocumentPosition(caption) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("2024")).toBeInTheDocument();
  });
});
