// public/offline.html with its real script, and the CSP that allows it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { OFFLINE_SCRIPT_HASH } from "@/lib/offline/offlinePage";
import { THEME_COLORS } from "@/lib/theme";
import { MAX_AGE_MS, STORE_KEY } from "@/lib/offline/store";

const html = readFileSync("public/offline.html", "utf8");
const page = new DOMParser().parseFromString(html, "text/html");
const script = page.querySelector("script")!.textContent!;
page.querySelector("script")!.remove();
const text = () => document.body.textContent!.replace(/\s+/g, " ");
const online = (value: boolean) => Object.defineProperty(navigator, "onLine", { configurable: true, value });

const listeners: [string, EventListenerOrEventListenerObject][] = [];
/** `location` is handed in: jsdom's own can't be replaced in every Node version. */
function open(location: Partial<Location> = window.location) {
  document.body.innerHTML = page.body.innerHTML;
  const add = window.addEventListener.bind(window);
  const spy = vi.spyOn(window, "addEventListener").mockImplementation((type, fn) => {
    listeners.push([type, fn!]);
    add(type, fn!);
  });
  new Function("location", script)(location);
  spy.mockRestore();
}
const keep = (age = 0) =>
  localStorage.setItem(
    STORE_KEY,
    JSON.stringify({
      owner: "u1",
      token: "t",
      status: { at: Date.now() - age, value: { headline: "All good", detail: "Everything works.", answers: [{ title: "Watching", word: "Working", text: "Play away.", tone: "ok" }] } },
      requests: { at: Date.now() - age, items: [{ title: "The Paper Harbour", year: 2024, text: "On its way" }] },
    }),
  );

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  online(false);
});
afterEach(() => {
  for (const [type, fn] of listeners.splice(0)) window.removeEventListener(type, fn);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  online(true);
});

describe("public/offline.html", () => {
  it("has the script the CSP allows, and loads nothing else", () => {
    expect(OFFLINE_SCRIPT_HASH).toBe(`sha256-${createHash("sha256").update(script).digest("base64")}`);
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(html).not.toMatch(/(src|href)=/);
  });

  it("says there is no connection and shows the last known state with its time", () => {
    keep();
    open();
    expect(text()).toContain("No connection");
    expect(text()).toContain("Last known ");
    expect(text()).toContain("Watching: Working");
    expect(text()).toContain("The Paper Harbour (2024)On its way");
  });

  it("names its tab like the other pages, and takes the light theme's browser colour", () => {
    expect(page.title).toBe("No connection · AERIE");
    // The page can't import them, so its own copies are held to the app's.
    expect(page.querySelector('meta[name="theme-color"]')!.getAttribute("content")).toBe(THEME_COLORS.dark);
    expect(html).toContain(`--bg: ${THEME_COLORS.dark};`);
    expect(html).toContain(`--bg: ${THEME_COLORS.light};`);
    document.head.innerHTML = page.head.innerHTML;
    localStorage.setItem("aerie.theme", "light");
    open();
    expect(document.title).toBe("No connection · AERIE");
    expect(document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content).toBe(THEME_COLORS.light);
    document.head.innerHTML = "";
    document.documentElement.className = "";
  });

  it("deletes what is older than 7 days instead of showing it", () => {
    keep(MAX_AGE_MS + 1000);
    open();
    expect(text()).not.toContain("Paper Harbour");
    expect(localStorage.getItem(STORE_KEY)).toBeNull();
  });

  it("shows nothing personal with nothing stored, or with an entry it can't read", () => {
    localStorage.setItem(STORE_KEY, "{");
    open();
    expect(text()).not.toContain("Your requests");
  });

  it("drops what it shows when another tab signs out", () => {
    keep();
    open();
    localStorage.clear();
    window.dispatchEvent(new Event("storage"));
    expect(text()).not.toContain("Paper Harbour");
  });

  it("tells a missing network from an Aerie that doesn't answer, and reloads once it does", async () => {
    const replace = vi.fn();
    const reload = vi.fn();
    const fetch = vi.fn().mockResolvedValue({ ok: false });
    vi.stubGlobal("fetch", fetch);
    open({ pathname: "/requests", replace, reload });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetch).not.toHaveBeenCalled();
    online(true);
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
    expect(text()).toContain("Aerie can't be reached");
    expect(reload).not.toHaveBeenCalled();
    fetch.mockRejectedValueOnce(new TypeError("down"));
    await vi.advanceTimersByTimeAsync(10_000);
    fetch.mockResolvedValue({ ok: true });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetch).toHaveBeenCalledWith("/api/health", { cache: "no-store" });
    expect(reload).toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });
});
