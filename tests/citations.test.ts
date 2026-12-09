import { describe, expect, it } from "vitest";
import {
  extractCitationIds,
  lexicalFaithfulness,
  scoreCitations,
  stripInvalidCitations,
  validateCitations,
} from "../src/lib/citations";

describe("citations", () => {
  it("extracts ids and drops ones that were not retrieved", () => {
    const text = "CTR was 4.1 percent [c:lumen-p5-ctr]. Invented [c:nope].";
    expect(extractCitationIds(text)).toEqual(["lumen-p5-ctr", "nope"]);
    const { valid, rejected } = validateCitations(["lumen-p5-ctr", "nope"], ["lumen-p5-ctr"]);
    expect(valid).toEqual(["lumen-p5-ctr"]);
    expect(rejected).toEqual(["nope"]);
    expect(stripInvalidCitations(text, new Set(valid))).not.toContain("nope");
  });

  it("scores gold precision separately from grounding", () => {
    const scores = scoreCitations({
      citedIds: ["gold", "distractor", "hallucinated"],
      retrievedIds: ["gold", "distractor"],
      relevantIds: ["gold"],
    });
    expect(scores.groundedPrecision).toBeCloseTo(2 / 3);
    expect(scores.goldPrecision).toBeCloseTo(1 / 3);
    expect(scores.goldRecall).toBe(1);
  });

  it("requires lexical overlap with the cited card", () => {
    const faithful = lexicalFaithfulness(
      "Campaign LMN-P5-2026 delivered a 4.1 percent CTR [c:lumen-p5-ctr].",
      [{ id: "lumen-p5-ctr", text: "Campaign LMN-P5-2026 delivered a 4.1 percent CTR." }]
    );
    expect(faithful.score).toBe(1);

    const unsupported = lexicalFaithfulness(
      "The watch cures injuries overnight [c:lumen-p5-ctr].",
      [{ id: "lumen-p5-ctr", text: "Campaign LMN-P5-2026 delivered a 4.1 percent CTR." }]
    );
    expect(unsupported.score).toBe(0);
  });
});
