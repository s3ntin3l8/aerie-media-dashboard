// Placeholders while a list, an admin table and a dialog wait for a `fetch` that is held back.
import { render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

// A plain function: a spy would keep its own hold of a promise that fails.
const operations = vi.hoisted(() => ({ answer: null as null | (() => Promise<unknown>) }));
vi.mock("@/app/(portal)/admin/operations-actions", () => ({ getOperations: () => operations.answer!() }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => ({ users: [], allServices: [] }), useSnapshot: (pick: (s: unknown) => unknown) => pick({ users: [], allServices: [] }) }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ setModalOpen: vi.fn(), modalOpen: false }) }));

import { LogsModal } from "@/components/modals/LogsModal";
import { HistoryList } from "@/components/streams/HistoryList";
import { AdminOperations } from "@/components/views/admin/AdminOperations";

const shapes = () => document.querySelectorAll(".aerie-skeleton").length;

/** A `fetch` that answers only when told to. */
function held() {
  let answer!: (r: unknown) => void;
  vi.stubGlobal("fetch", vi.fn(() => new Promise((resolve) => (answer = resolve))));
  return (body: unknown, ok = true) => answer({ ok, status: ok ? 200 : 500, json: async () => body });
}

afterEach(() => vi.unstubAllGlobals());

describe("a list", () => {
  const item = { id: 1, title: "Salt Meridian", kind: "movie", user: "Ada", started: 1_700_000_000, duration: 60, watchedStatus: 1 };

  it("shows placeholders and no empty state, then the rows", async () => {
    const answer = held();
    render(<HistoryList isAdmin={false} />);
    expect(await screen.findByText("Loading the history…")).toHaveAttribute("role", "status");
    expect(shapes()).toBeGreaterThan(0);
    expect(screen.queryByText("No streams in the last 7 days")).toBeNull();
    answer({ history: [item] });
    expect(await screen.findByText("Salt Meridian")).toBeInTheDocument();
    expect(shapes()).toBe(0);
  });

  it("leaves none after a failure, and does not call it empty", async () => {
    const answer = held();
    render(<HistoryList isAdmin={false} />);
    await screen.findByText("Loading the history…");
    answer({}, false);
    expect(await screen.findByText("Couldn't load history")).toBeInTheDocument();
    expect(screen.queryByText("No streams in the last 7 days")).toBeNull();
    expect(shapes()).toBe(0);
  });
});

describe("an admin table", () => {
  const page = { entries: [], more: false, people: [], services: [] };
  function heldPage() {
    let resolve!: (v: unknown) => void;
    let reject!: (e: Error) => void;
    const promise = new Promise((ok, no) => ([resolve, reject] = [ok, no]));
    operations.answer = () => promise;
    return { resolve: () => resolve(page), reject: () => reject(new Error("down")) };
  }

  it("shows placeholders, then what it read", async () => {
    const read = heldPage();
    render(<AdminOperations isMobile={false} />);
    expect(await screen.findByText("Loading activity…")).toHaveAttribute("role", "status");
    expect(shapes()).toBeGreaterThan(0);
    read.resolve();
    expect(await screen.findByText("Nothing has been changed from Aerie yet.")).toBeInTheDocument();
    expect(shapes()).toBe(0);
  });

  it("leaves none after a failure", async () => {
    const read = heldPage();
    render(<AdminOperations isMobile={false} />);
    await screen.findByText("Loading activity…");
    read.reject();
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t load the activity.");
    expect(shapes()).toBe(0);
  });
});

describe("a dialog", () => {
  const logs = <LogsModal open serviceId="sonarr" serviceName="Sonarr" onClose={() => {}} />;

  it("shows placeholders, then the lines", async () => {
    const answer = held();
    render(logs);
    expect(await screen.findByText("Loading logs…")).toHaveAttribute("role", "status");
    expect(shapes()).toBeGreaterThan(0);
    expect(screen.queryByText("No log lines in the recent window.")).toBeNull();
    answer([{ ts: "2026-10-15T10:00:00Z", tsNs: "1", line: "series refreshed" }]);
    expect(await screen.findByText("series refreshed")).toBeInTheDocument();
    expect(shapes()).toBe(0);
  });

  it("leaves none after a failure", async () => {
    const answer = held();
    render(logs);
    await screen.findByText("Loading logs…");
    answer({}, false);
    expect(await screen.findByText(/Could not load logs/)).toBeInTheDocument();
    expect(shapes()).toBe(0);
  });
});
