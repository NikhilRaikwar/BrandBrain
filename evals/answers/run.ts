import fs from "fs";
import path from "path";
import { lexicalFaithfulness, scoreCitations } from "../../src/lib/citations";

type Fixture = {
  name: string;
  answer: string;
  cited_ids: string[];
  retrieved_ids: string[];
  relevant_ids: string[];
  cards: Array<{ id: string; text: string }>;
};

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function main() {
  const fixtures = fs
    .readFileSync(path.join(__dirname, "fixtures.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as Fixture);

  const rows = fixtures.map((fixture) => {
    const citations = scoreCitations({
      citedIds: fixture.cited_ids,
      retrievedIds: fixture.retrieved_ids,
      relevantIds: fixture.relevant_ids,
    });
    const faith = lexicalFaithfulness(fixture.answer, fixture.cards);
    return { name: fixture.name, ...citations, faithfulness: faith.score };
  });

  console.log("Answer-scorer fixtures (hand-written; not a model run)\n");
  console.log("| Fixture | Grounded precision | Gold precision | Gold recall | Lexical faithfulness |");
  console.log("| --- | --- | --- | --- | --- |");
  for (const row of rows) {
    const faith = row.faithfulness === null ? "n/a" : `${(row.faithfulness * 100).toFixed(1)}%`;
    console.log(
      `| ${row.name} | ${(row.groundedPrecision * 100).toFixed(1)}% | ${(row.goldPrecision * 100).toFixed(1)}% | ${(row.goldRecall * 100).toFixed(1)}% | ${faith} |`
    );
  }
  console.log(
    `\nMacro grounded precision ${mean(rows.map((row) => row.groundedPrecision)).toFixed(3)}; gold precision ${mean(rows.map((row) => row.goldPrecision)).toFixed(3)}.`
  );

  const supported = rows.find((row) => row.name === "supported");
  const hallucinated = rows.find((row) => row.name === "hallucinated-id");
  const distractor = rows.find((row) => row.name === "cited-distractor");
  if (!supported || supported.goldPrecision !== 1 || supported.faithfulness !== 1) {
    throw new Error("Supported fixture did not score as fully grounded.");
  }
  if (!hallucinated || hallucinated.groundedPrecision !== 0) {
    throw new Error("Hallucinated citation was treated as grounded.");
  }
  if (!distractor || distractor.goldPrecision !== 0 || distractor.groundedPrecision !== 1) {
    throw new Error("Distractor citation was not scored as grounded-but-not-gold.");
  }

  const live = process.argv.includes("--live");
  const hasKey = Boolean(process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY);
  if (!live || !hasKey) {
    console.log(
      "\nLive model answer eval: SKIPPED. No faithfulness or citation number was measured from a model. Pass --live with a provider key to run it."
    );
    return;
  }
  console.log("\nLive model answer eval is not executed in this build. The flag is reserved and did not produce a number.");
}

main();
