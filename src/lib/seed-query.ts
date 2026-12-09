import fs from "fs";
import path from "path";
import { ABSTAIN_ANSWER, extractiveAnswer } from "./answer";
import { citationLabel } from "./citations";
import { cardTextHash, questionTextHash, type SeedCard } from "./corpus-hash";
import { createMemoryBackend, SEED_BRAIN_ID } from "./memory-backend";
import { retrieveCards } from "./retrieval";

type EmbeddingFile = {
  card_text_sha256: string;
  query_text_sha256: string;
  cards: Record<string, number[]>;
  queries: Record<string, number[]>;
};

function seedRoot() {
  return path.join(process.cwd(), "evals", "retrieval");
}

export function loadSeed() {
  const root = seedRoot();
  const cards = JSON.parse(fs.readFileSync(path.join(root, "corpus.json"), "utf8")) as SeedCard[];
  const questions = fs
    .readFileSync(path.join(root, "golden.jsonl"), "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line).question as string);
  const embeddings = JSON.parse(fs.readFileSync(path.join(root, "embeddings.json"), "utf8")) as EmbeddingFile;
  if (embeddings.card_text_sha256 !== cardTextHash(cards) || embeddings.query_text_sha256 !== questionTextHash(questions)) {
    throw new Error("Seed embeddings are stale. Run npm run eval:embed.");
  }
  return { cards, embeddings };
}

function publishedHybridGate(): number | null {
  const file = path.join(seedRoot(), "results.json");
  if (!fs.existsSync(file)) return null;
  const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { thresholds?: { hybrid?: number | null } };
  return typeof parsed.thresholds?.hybrid === "number" ? parsed.thresholds.hybrid : null;
}

export async function answerSeedQuestion(question: string) {
  const { cards, embeddings } = loadSeed();
  const retrieval = await retrieveCards(
    createMemoryBackend({
      brainId: SEED_BRAIN_ID,
      cards,
      cardEmbeddings: embeddings.cards,
      queryEmbeddings: embeddings.queries,
    }),
    SEED_BRAIN_ID,
    question,
    { mode: "hybrid", limit: 8 }
  );
  const gate = publishedHybridGate();
  const topScore = retrieval.cards[0]?.score ?? null;
  if (retrieval.cards.length === 0 || (gate !== null && (topScore === null || topScore <= gate))) {
    return {
      answer: ABSTAIN_ANSWER,
      citations: [],
      sources: [],
      abstained: true,
      retrieval_mode: "abstain",
      answer_mode: "extractive",
      degraded: retrieval.degraded,
      cost_usd: 0,
      public: true,
    };
  }
  const answer = extractiveAnswer(retrieval.cards);
  const citations = retrieval.cards
    .filter((card) => answer.citedIds.includes(card.id))
    .map((card) => ({
      id: card.id,
      label: citationLabel(card),
    }));
  return {
    answer: answer.answer,
    citations,
    sources: citations.map((citation) => citation.label),
    abstained: answer.abstain,
    retrieval_mode: retrieval.retrievalMode,
    answer_mode: answer.answerMode,
    degraded: retrieval.degraded,
    cost_usd: 0,
    public: true,
  };
}
