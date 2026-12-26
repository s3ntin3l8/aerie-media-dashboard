import { describe, it, expect, vi } from "vitest";

// The insecureTls path goes through undici's own fetch, not the global one.
const undiciFetch = vi.hoisted(() => vi.fn());
vi.mock("undici", () => ({ fetch: undiciFetch, Agent: class {} }));

import { fetchJson, IntegrationError } from "@/lib/integrations/http";

const get = () => fetchJson("https://svc/api", { service: "svc", insecureTls: true });

describe("fetchJson with insecureTls", () => {
  it.each([200, 204])("resolves to undefined for an empty %i", async (status) => {
    undiciFetch.mockResolvedValue(new Response(null, { status }));
    await expect(get()).resolves.toBeUndefined();
  });

  it("throws IntegrationError for a non-empty body that is not JSON", async () => {
    undiciFetch.mockResolvedValue(new Response("nope"));
    await expect(get()).rejects.toBeInstanceOf(IntegrationError);
  });

  it("carries the error detail of a non-2xx response", async () => {
    undiciFetch.mockResolvedValue(Response.json([{ errorMessage: "Path is in use" }], { status: 400 }));
    await expect(get()).rejects.toMatchObject({ status: 400, detail: "Path is in use" });
  });
});
