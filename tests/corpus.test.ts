import fs from "fs";
import { describe, expect, it } from "vitest";
import { cardTextHash, questionTextHash, type SeedCard } from "../src/lib/corpus-hash";

type Query = {
  id: string;
  split: "train" | "test";
  should_abstain: boolean;
  question: string;
  expected_card_ids: string[];
};

describe("seed corpus", () => {
  const cards = JSON.parse(fs.readFileSync("evals/retrieval/corpus.json", "utf8")) as SeedCard[];
  const queries = fs
    .readFileSync("evals/retrieval/golden.jsonl", "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as Query);
  const embeddings = JSON.parse(fs.readFileSync("evals/retrieval/embeddings.json", "utf8")) as {
    model: string;
    dimensions: number;
    card_text_sha256: string;
    query_text_sha256: string;
    cards: Record<string, number[]>;
    queries: Record<string, number[]>;
  };

  it("points every label at a real card and keeps both splits", () => {
    const ids = new Set(cards.map((card) => card.id));
    expect(ids.size).toBe(cards.length);
    expect(queries.filter((query) => query.split === "test").length).toBeGreaterThan(20);
    for (const query of queries) {
      expect(query.should_abstain).toBe(query.expected_card_ids.length === 0);
      for (const id of query.expected_card_ids) expect(ids.has(id)).toBe(true);
    }
  });

  it("matches the committed MiniLM embedding hashes", () => {
    expect(embeddings.model).toBe("Xenova/all-MiniLM-L6-v2");
    expect(embeddings.dimensions).toBe(384);
    expect(embeddings.card_text_sha256).toBe(cardTextHash(cards));
    expect(embeddings.query_text_sha256).toBe(questionTextHash(queries.map((query) => query.question)));
    expect(Object.keys(embeddings.cards)).toHaveLength(cards.length);
    expect(embeddings.cards[cards[0].id]).toHaveLength(384);
  });
});
