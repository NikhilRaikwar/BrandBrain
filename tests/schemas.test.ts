import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { extractedConceptsSchema, ogilvyScoreSchema, parseModelJson } from "../src/lib/schemas";

describe("structured parsing", () => {
  it("accepts a fenced JSON object and rejects a prose blob with an embedded array", () => {
    const parsed = parseModelJson('```json\n{"concepts":[{"concept":"Voice","summary":"Direct.","tags":["tone"]}]}\n```');
    expect(extractedConceptsSchema.parse(parsed).concepts).toHaveLength(1);
    expect(() => parseModelJson('Here is the list:\n[{"concept":"Voice","summary":"Direct.","tags":["tone"]}]')).toThrow();
  });

  it("rejects a score payload missing the rewrite", () => {
    expect(() =>
      ogilvyScoreSchema.parse({
        overall_score: 40,
        breakdown: [{ principle: "Headline", score: 2, comment: "Vague." }],
        top_3_failures: [{ principle: "Headline", what_went_wrong: "Vague.", how_to_fix: "Name the product." }],
      })
    ).toThrow();
  });
});

describe("production paths", () => {
  it("query route calls retrieveCards and does not keep the duplicated keyword filter", () => {
    const source = readFileSync("src/app/api/query/route.ts", "utf8");
    expect(source).toContain("retrieveCards");
    expect(source).not.toContain("keywordFilter");
    expect(source).not.toContain("reciprocalRankFusion");
  });

  it("ingest uses the zod schema and does not regex-scan for an array", () => {
    const source = readFileSync("src/app/api/ingest/route.ts", "utf8");
    expect(source).toContain("extractedConceptsSchema");
    expect(source).not.toMatch(/match\(\s*\/\\\[/);
  });
});
