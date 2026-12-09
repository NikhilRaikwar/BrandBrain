import type { RetrievalBackend } from "./retrieval";
import type { RankableCard } from "./rank";
import { rankByCosine } from "./vector-rank";

export function createMemoryBackend(args: {
  brainId: string;
  cards: RankableCard[];
  cardEmbeddings?: Record<string, number[]>;
  queryEmbeddings?: Record<string, number[]>;
}): RetrievalBackend {
  const cards = args.cards;
  const vectors = new Map(Object.entries(args.cardEmbeddings ?? {}));

  return {
    async listCards(brainId: string) {
      if (brainId !== args.brainId) return [];
      return cards;
    },
    async embedQuery(text: string) {
      return args.queryEmbeddings?.[text] ?? null;
    },
    async vectorSearch(_brainId, embedding, limit) {
      return rankByCosine(cards, vectors, embedding, limit);
    },
  };
}

export const SEED_BRAIN_ID = "seed";
