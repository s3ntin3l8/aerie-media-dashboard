// What /requests?view=…&status=… opens.
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/auth/pageGuard", () => ({ guardPageAny: vi.fn() }));
vi.mock("@/components/views/requests/RequestsScreen", () => ({ RequestsScreen: () => null }));

import RequestsPage from "@/app/(portal)/requests/page";

const open = async (params: { view?: string; status?: string }) => (await RequestsPage({ searchParams: Promise.resolve(params) })).props;

describe("the requests page's address", () => {
  it("opens everyone's at ?view=everyone and at the old ?view=earlier", async () => {
    expect(await open({ view: "everyone" })).toMatchObject({ view: "everyone" });
    expect(await open({ view: "earlier" })).toMatchObject({ view: "everyone" });
    expect(await open({ view: "yours" })).toMatchObject({ view: "yours" });
    expect(await open({})).toMatchObject({ view: "decide" });
  });

  it("passes on a status it knows, and drops another", async () => {
    expect(await open({ view: "everyone", status: "way" })).toMatchObject({ status: "way" });
    expect((await open({ view: "everyone", status: "x" })).status).toBeUndefined();
  });
});
