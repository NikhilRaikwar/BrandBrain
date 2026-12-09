import { describe, expect, it } from "vitest";
import { createMemoryBackend, SEED_BRAIN_ID } from "../src/lib/memory-backend";
import { rankCards } from "../src/lib/rank";
import { retrieveCards } from "../src/lib/retrieval";

const cards = [
  {
    id: "code",
    concept: "Launch code",
    summary: "Campaign LMN-P5-2026 delivered a 4.1 percent CTR.",
    client_name: "Lumen",
    tags: ["ctr"],
  },
  {
    id: "voice",
    concept: "Voice",
    summary: "Direct Hindi-English, never synergy or leverage.",
    client_name: "Lumen",
    tags: ["tone"],
  },
];

describe("rankCards", () => {
  it("uses bm25 order when vector hits are absent", () => {
    const ranked = rankCards({ cards, question: "LMN-P5-2026 CTR", mode: "hybrid", vectorHits: [] });
    expect(ranked.degraded).toBe(true);
    expect(ranked.mode).toBe("bm25");
    expect(ranked.cards[0]?.id).toBe("code");
  });

  it("fuses a strong vector hit with lexical rank", () => {
    const ranked = rankCards({
      cards,
      question: "How should Lumen sound?",
      mode: "hybrid",
      vectorHits: [{ ...cards[1], similarity: 0.82 }],
    });
    expect(ranked.mode).toBe("hybrid");
    expect(ranked.cards[0]?.id).toBe("voice");
  });
});

describe("retrieveCards", () => {
  it("runs the production function on an in-memory backend", async () => {
    const backend = createMemoryBackend({
      brainId: SEED_BRAIN_ID,
      cards,
      cardEmbeddings: {
        code: [1, 0],
        voice: [0, 1],
      },
      queryEmbeddings: {
        "leave the phone": [0, 1],
      },
    });
    const result = await retrieveCards(backend, SEED_BRAIN_ID, "leave the phone", {
      mode: "vector",
      allowDegrade: false,
    });
    expect(result.retrievalMode).toBe("vector");
    expect(result.cards[0]?.id).toBe("voice");
  });
});
