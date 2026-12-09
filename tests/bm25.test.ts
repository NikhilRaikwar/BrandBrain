import { describe, expect, it } from "vitest";
import { bm25Idf, bm25Scores, buildBm25Index } from "../src/lib/bm25";
import { tokenize } from "../src/lib/text";

describe("tokenize", () => {
  it("keeps a campaign code whole and in parts", () => {
    expect(tokenize("Campaign LMN-P5-2026 spent ₹18L")).toEqual(
      expect.arrayContaining(["lmn-p5-2026", "lmn", "p5", "2026", "campaign", "spent", "18l"])
    );
  });
});

describe("bm25", () => {
  it("ranks the document that contains the rare code first", () => {
    const index = buildBm25Index([
      { id: "code", text: "Campaign LMN-P5-2026 click rate was 4.1 percent" },
      { id: "generic", text: "The youth launch click rate beat the category" },
    ]);
    const ranked = bm25Scores(index, "What did LMN-P5-2026 deliver?");
    expect(ranked[0]?.id).toBe("code");
    expect(ranked[0]?.score).toBeGreaterThan(ranked[1]?.score ?? 0);
  });

  it("scores a short specific document above a long one with the same term count", () => {
    const filler = Array.from({ length: 80 }, () => "padding").join(" ");
    const index = buildBm25Index([
      { id: "short", text: "zircon battery lasts a week" },
      { id: "long", text: `zircon battery ${filler}` },
    ]);
    const ranked = bm25Scores(index, "zircon battery");
    expect(ranked[0]?.id).toBe("short");
  });

  it("returns zero when nothing overlaps", () => {
    const index = buildBm25Index([{ id: "a", text: "harbor fixed deposit rate" }]);
    expect(bm25Scores(index, "quantum cryogenic starship")[0]?.score).toBe(0);
  });

  it("gives a rarer term a higher idf", () => {
    expect(bm25Idf(10, 1)).toBeGreaterThan(bm25Idf(10, 9));
  });
});
