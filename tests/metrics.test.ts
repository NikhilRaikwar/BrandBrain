import { describe, expect, it } from "vitest";
import { fitAbstainThreshold, ndcgAtK, precisionAtK, recallAtK, reciprocalRank } from "../src/lib/metrics";

describe("ranking metrics", () => {
  it("computes recall, precision, mrr, and ndcg", () => {
    const retrieved = ["a", "x", "b"];
    expect(recallAtK(retrieved, ["a", "b"], 5)).toBe(1);
    expect(precisionAtK(retrieved, ["a", "b"], 5)).toBe(2 / 5);
    expect(reciprocalRank(retrieved, ["b"])).toBeCloseTo(1 / 3);
    expect(ndcgAtK(["a"], ["a"], 5)).toBe(1);
    expect(ndcgAtK(["x", "a"], ["a"], 5)).toBeLessThan(1);
  });
});

describe("abstain threshold fit", () => {
  it("keeps a gate that catches zero-score abstains without dropping answerable queries", () => {
    const threshold = fitAbstainThreshold([
      { shouldAbstain: false, topScore: 2, rankedIds: ["a"], relevantIds: ["a"] },
      { shouldAbstain: false, topScore: 3, rankedIds: ["b"], relevantIds: ["b"] },
      { shouldAbstain: true, topScore: 0, rankedIds: ["z"], relevantIds: [] },
    ]);
    expect(threshold).toBe(0);
  });
});
