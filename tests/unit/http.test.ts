import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fetchJson, fetchRaw, IntegrationError } from "@/lib/integrations/http";

describe("IntegrationError", () => {
  it("sets service, message, and status", () => {
    const err = new IntegrationError("gatus", "HTTP 404 for /api", 404);
    expect(err.service).toBe("gatus");
    expect(err.status).toBe(404);
    expect(err.message).toBe("[gatus] HTTP 404 for /api");
    expect(err.name).toBe("IntegrationError");
  });

  it.each([
    ["HTTP 500 for http://svc:81/api/v2?apikey=s3cret&cmd=x", "HTTP 500 for http://svc:81/api/v2"],
    ["Request cannot be constructed from a URL that includes credentials: http://bob:s3cret@svc/api", "Request cannot be constructed from a URL that includes credentials: http://svc/api"],
    ["Failed to parse URL from svc/api?apikey=s3 cret", "Failed to parse URL from svc/api"],
    ["HTTP 500 for PUT /library/optimize?async=1", "HTTP 500 for PUT /library/optimize"],
    ["what now? nothing", "what now? nothing"],
  ])("keeps a query and a password out of %s", (message, expected) => {
    expect(new IntegrationError("svc", message).message).toBe(`[svc] ${expected}`);
  });

  it("works without status", () => {
    const err = new IntegrationError("sonarr", "network error");
    expect(err.service).toBe("sonarr");
    expect(err.status).toBeUndefined();
    expect(err.message).toBe("[sonarr] network error");
  });
});

describe("fetchJson", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.fetch = originalFetch;
  });

  it("makes a GET request and returns parsed JSON", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(Response.json({ status: "up" }));

    const result = await fetchJson<{ status: string }>("http://svc/api", { service: "svc" });
    expect(result).toEqual({ status: "up" });
    expect(globalThis.fetch).toHaveBeenCalledWith("http://svc/api", expect.objectContaining({
      method: "GET",
      cache: "no-store",
    }));
  });

  it("merges custom headers with Accept", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(Response.json({}));

    await fetchJson("http://svc/api", {
      service: "svc",
      headers: { "X-Api-Key": "abc123" },
    });

    const callArgs = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(callArgs[1].headers).toEqual(
      expect.objectContaining({
        Accept: "application/json",
        "X-Api-Key": "abc123",
      }),
    );
  });

  it("sends POST with JSON body", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(Response.json({}));

    await fetchJson("http://svc/api", {
      service: "svc",
      method: "POST",
      body: { name: "test" },
    });

    const callArgs = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(callArgs[1].method).toBe("POST");
    expect(callArgs[1].body).toBe(JSON.stringify({ name: "test" }));
  });

  it("does not send body when body is null/undefined", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(Response.json({}));

    await fetchJson("http://svc/api", { service: "svc" });

    const callArgs = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(callArgs[1].body).toBeUndefined();
    expect(callArgs[1].headers).not.toHaveProperty("Content-Type");
  });

  it("lets a caller's Content-Type win over the JSON default", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}));
    globalThis.fetch = fetchMock;

    await fetchJson("http://svc/api", { service: "svc", method: "POST", headers: { "Content-Type": "text/json" }, body: {} });

    expect(fetchMock.mock.calls[0][1].headers["Content-Type"]).toBe("text/json");
  });

  it("throws IntegrationError on HTTP error with status", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
    });

    await expect(
      fetchJson("http://svc/api", { service: "svc" }),
    ).rejects.toThrow(IntegrationError);

    await expect(
      fetchJson("http://svc/api", { service: "svc" }),
    ).rejects.toThrow("HTTP 503");
  });

  it.each([
    ["an HTTP error", () => Promise.resolve(new Response(null, { status: 500 }))],
    ["a failed connection", (url: string) => Promise.reject(new TypeError(`Failed to parse URL from ${url}`))],
  ])("leaves the key out of the error after %s", async (_name, answer) => {
    globalThis.fetch = vi.fn().mockImplementation(answer);
    const error = await fetchJson("http://svc/api?apikey=s3cret", { service: "svc" }).catch((e: Error) => e);
    expect((error as Error).message).toContain("http://svc/api");
    expect((error as Error).message).not.toContain("s3cret");
  });

  it("wraps network errors in IntegrationError", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));

    await expect(
      fetchJson("http://svc/api", { service: "svc" }),
    ).rejects.toThrow(IntegrationError);
  });

  it("re-throws IntegrationError as-is (does not wrap)", async () => {
    const httpErr = new IntegrationError("svc", "HTTP 500 for /api", 500);
    globalThis.fetch = vi.fn().mockRejectedValue(httpErr);

    try {
      await fetchJson("http://svc/api", { service: "svc" });
      expect.unreachable("should have thrown");
    } catch (e) {
      expect(e).toBe(httpErr);
    }
  });

  it("aborts requests that exceed the timeout", async () => {
    vi.useRealTimers();
    let abortSignal: AbortSignal | undefined;
    globalThis.fetch = vi.fn().mockImplementation(async (_url: string, opts: RequestInit) => {
      abortSignal = opts.signal ?? undefined;
      await new Promise((_resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new DOMException("The operation was aborted.", "AbortError"));
        }, 10000);
        opts.signal?.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(new DOMException("The operation was aborted.", "AbortError"));
        });
      });
      return Response.json({});
    });

    const promise = fetchJson("http://svc/api", { service: "svc", timeoutMs: 50 });
    await expect(promise).rejects.toThrow(IntegrationError);
    expect(abortSignal?.aborted ?? false).toBe(true);
  });

  it.each([200, 204])("resolves to undefined for an empty %i", async (status) => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response(null, { status }));
    await expect(fetchJson("http://svc/api", { service: "svc", method: "DELETE" })).resolves.toBeUndefined();
  });

  it("throws IntegrationError for a non-empty body that is not JSON", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response("<html>nope</html>"));
    await expect(fetchJson("http://svc/api", { service: "svc" })).rejects.toBeInstanceOf(IntegrationError);
  });

  it.each([
    ["message", { message: "Request not found" }, "Request not found"],
    ["errorMessage array", [{ errorMessage: "Path is in use" }, { errorMessage: "other" }], "Path is in use"],
    ["over-long message", { message: "x".repeat(500) }, "x".repeat(300)],
    ["unrecognized JSON", { error: "nope" }, undefined],
    ["null", null, undefined],
  ])("reads the error detail from a %s body", async (_name, body, detail) => {
    globalThis.fetch = vi.fn().mockResolvedValue(Response.json(body, { status: 409 }));
    await expect(fetchJson("http://svc/api", { service: "svc" })).rejects.toMatchObject({
      status: 409,
      message: "[svc] HTTP 409 for http://svc/api",
      detail,
    });
  });

  it("leaves detail unset when the error body is not JSON", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(new Response("Bad Gateway", { status: 502 }));
    await expect(fetchJson("http://svc/api", { service: "svc" })).rejects.toMatchObject({ status: 502, detail: undefined });
  });

  it("clears the timeout on success", async () => {
    const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");
    globalThis.fetch = vi.fn().mockResolvedValue(Response.json({ ok: true }));

    await fetchJson("http://svc/api", { service: "svc" });
    expect(clearTimeoutSpy).toHaveBeenCalled();
    clearTimeoutSpy.mockRestore();
  });
});

describe("fetchRaw", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });

  it("returns the raw Response WITHOUT throwing on a non-2xx status (caller inspects it)", async () => {
    const res = { ok: false, status: 403, headers: new Headers({ "set-cookie": "SID=x" }) };
    globalThis.fetch = vi.fn().mockResolvedValue(res);
    const out = await fetchRaw("http://svc/login", { service: "qbittorrent" });
    expect(out).toBe(res); // no JSON parse, no throw — unlike fetchJson
    expect(out.status).toBe(403);
  });

  it("passes a string body through verbatim (form-encoded login) and defaults to GET", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true });
    await fetchRaw("http://svc/login", { service: "qbittorrent", method: "POST", body: "username=u&password=p" });
    const init = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(init.method).toBe("POST");
    expect(init.body).toBe("username=u&password=p"); // not JSON.stringify'd
  });

  it("JSON-serializes a non-string body", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true });
    await fetchRaw("http://svc/x", { service: "svc", method: "POST", body: { a: 1 } });
    const init = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(init.body).toBe(JSON.stringify({ a: 1 }));
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
  });

  it("keeps the caller's Content-Type, in any spelling", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true });
    await fetchRaw("http://svc/x", { service: "svc", method: "POST", body: { a: 1 }, headers: { "content-type": "application/x+json" } });
    const init = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(init.headers).toEqual({ "content-type": "application/x+json" });
  });

  it("wraps network errors in IntegrationError", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    await expect(fetchRaw("http://svc/x", { service: "svc" })).rejects.toThrow(IntegrationError);
  });
});