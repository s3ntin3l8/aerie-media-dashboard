import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { currentFacts } from "@/lib/media/fileFacts";
import { factsText } from "@/lib/media/replacements/view";

describe("factsText", () => {
  it("says a file's sound as it was read, without losing Digital+", () => {
    const facts = currentFacts([{ size: 1, mediaInfo: { audioCodec: "EAC3 Atmos", resolution: "3840x2160", runTime: "1:40:00", audioLanguages: "eng" } }]);
    expect(facts.sound).toBe("Dolby Digital+ Atmos");
    expect(factsText(facts)).toContain("Dolby Digital+ Atmos");
  });
});
