import fs from "fs";
import path from "path";
import { cardText } from "../../src/lib/embeddings";
import { cardTextHash, questionTextHash, type SeedCard } from "../../src/lib/corpus-hash";

const root = __dirname;
const MODEL = "Xenova/all-MiniLM-L6-v2";

function roundVector(values: ArrayLike<number>): number[] {
  return Array.from(values, (value) => Math.round(value * 1e6) / 1e6);
}

async function embedAll(texts: string[]): Promise<number[][]> {
  const { pipeline, env } = await import("@huggingface/transformers");
  env.cacheDir = path.join("/tmp", "brandbrain-hf");
  const extractor = await pipeline("feature-extraction", MODEL);
  const vectors: number[][] = [];
  for (let index = 0; index < texts.length; index++) {
    const output = await extractor(texts[index], { pooling: "mean", normalize: true });
    const vector = roundVector(output.data as Float32Array);
    if (vector.length !== 384) {
      throw new Error(`Expected 384 dimensions, got ${vector.length}`);
    }
    vectors.push(vector);
    if ((index + 1) % 16 === 0 || index === texts.length - 1) {
      console.log(`embedded ${index + 1}/${texts.length}`);
    }
  }
  return vectors;
}

async function main() {
  const cards = JSON.parse(fs.readFileSync(path.join(root, "corpus.json"), "utf8")) as SeedCard[];
  const questions = fs
    .readFileSync(path.join(root, "golden.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line).question as string);

  console.log(`Embedding ${cards.length} cards and ${questions.length} questions with ${MODEL}`);
  const cardVectors = await embedAll(cards.map((card) => cardText(card)));
  const queryVectors = await embedAll(questions);

  const payload = {
    model: MODEL,
    dimensions: 384,
    pooling: "mean",
    normalize: true,
    card_text_sha256: cardTextHash(cards),
    query_text_sha256: questionTextHash(questions),
    cards: Object.fromEntries(cards.map((card, index) => [card.id, cardVectors[index]])),
    queries: Object.fromEntries(questions.map((question, index) => [question, queryVectors[index]])),
  };

  fs.writeFileSync(path.join(root, "embeddings.json"), JSON.stringify(payload));
  console.log("Wrote evals/retrieval/embeddings.json");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
