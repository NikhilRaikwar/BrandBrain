import { answerSeedQuestion } from "../src/lib/seed-query";

function mainQuestion(): string {
  const args = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
  return args.join(" ").trim() || "What CTR and spend did campaign LMN-P5-2026 report?";
}

async function main() {
  const question = mainQuestion();
  const result = await answerSeedQuestion(question);
  console.log(JSON.stringify({ question, ...result }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
