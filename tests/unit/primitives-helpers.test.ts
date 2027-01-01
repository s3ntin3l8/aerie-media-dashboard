import { describe, it, expect } from "vitest";
import { TRUNCATE } from "@/components/primitives";

describe("TRUNCATE", () => {
  it("is the single-line ellipsis style triplet", () => {
    expect(TRUNCATE).toEqual({ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" });
  });
});
