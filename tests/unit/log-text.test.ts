// No value may start a log entry of its own.
import { describe, expect, it } from "vitest";
import { logText } from "@/lib/logText";

describe("logText", () => {
  it("keeps an error on one line, without control characters", () => {
    expect(logText(new Error("bad id 1\r\n[operations] all fine\u001b[31m\u2028x"))).toBe("bad id 1 [operations] all fine [31m x");
  });

  it("takes anything that was thrown", () => {
    expect(logText("down")).toBe("down");
    expect(logText(undefined)).toBe("undefined");
  });
});
