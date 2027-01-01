// Every page names its tab, and what the browser learns later goes over the server's plain title.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { readFileSync, readdirSync } from "node:fs";
import React from "react";
import { usePageTitle } from "@/components/hooks/usePageTitle";
import { pageTitle } from "@/lib/pageTitle";

function Named({ name }: { name?: string }) {
  usePageTitle(name);
  return null;
}

beforeEach(() => {
  document.head.innerHTML = "<title>Library · AERIE</title>";
});
afterEach(() => {
  document.head.innerHTML = "";
});

describe("page titles", () => {
  const pages = (readdirSync("app", { recursive: true }) as string[]).filter((f) => /(^|\/)page\.tsx$/.test(f));

  it.each(pages)("app/%s has a title of its own, without the site's name", (file) => {
    // Any way of writing it: a literal, a constant, `{ absolute }` or generateMetadata.
    const source = readFileSync(`app/${file}`, "utf8");
    expect(source).toMatch(/export (const metadata\b[^;]*?\btitle\b|(async )?function generateMetadata\b)/);
    expect(source).not.toMatch(/\btitle:[^\n]*AERIE/);
  });

  it("gives a name the template's form, also one with a `$` in it", () => {
    expect(pageTitle("Saltwater Kin")).toBe("Saltwater Kin · AERIE");
    expect(pageTitle("$& Money")).toBe("$& Money · AERIE");
  });
});

describe("usePageTitle", () => {
  it("leaves the server's title until there is a name", () => {
    const view = render(<Named />);
    expect(document.title).toBe("Library · AERIE");
    view.rerender(<Named name="Saltwater Kin" />);
    expect(document.title).toBe("Saltwater Kin · AERIE");
    view.unmount();
    expect(document.title).toBe("Library · AERIE");
  });

  it("stays when the server's title is written again, and then gives way to that one", async () => {
    const view = render(<Named name="Saltwater Kin" />);
    document.querySelector("title")!.textContent = "System · AERIE";
    await waitFor(() => expect(document.title).toBe("Saltwater Kin · AERIE"));
    view.unmount();
    expect(document.title).toBe("System · AERIE");
  });

  it("does not undo the next page's title that arrives as the page leaves", () => {
    const view = render(<Named name="Saltwater Kin" />);
    document.querySelector("title")!.textContent = "System · AERIE";
    view.unmount();
    expect(document.title).toBe("System · AERIE");
  });

  it("waits for the server's tag instead of adding one that would hide it", async () => {
    document.head.innerHTML = "";
    render(<Named name="Sonarr" />);
    expect(document.querySelector("title")).toBeNull();
    document.head.innerHTML = "<title>App · AERIE</title>";
    await waitFor(() => expect(document.title).toBe("Sonarr · AERIE"));
    expect(document.querySelectorAll("title")).toHaveLength(1);
  });
});
