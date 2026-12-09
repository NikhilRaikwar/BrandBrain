import { describe, expect, it } from "vitest";
import { reciprocalRankFusion } from "../src/lib/rrf";

describe("reciprocal rank fusion", () => {
  it("adds 1/(k+rank) from each list", () => {
    const fused = reciprocalRankFusion(
      [
        [{ id: "a" }, { id: "b" }],
        [{ id: "b" }, { id: "a" }],
      ],
      60
    );
    const a = fused.find((row) => row.id === "a");
    const b = fused.find((row) => row.id === "b");
    expect(a?.score).toBeCloseTo(1 / 61 + 1 / 62, 10);
    expect(b?.score).toBeCloseTo(1 / 61 + 1 / 62, 10);
  });

  it("prefers a document that both lists rank first", () => {
    const fused = reciprocalRankFusion([[{ id: "both" }, { id: "only-vector" }], [{ id: "both" }]], 60);
    expect(fused[0]?.id).toBe("both");
    expect(fused[0]?.score).toBeGreaterThan(fused[1]?.score ?? 0);
  });
});
