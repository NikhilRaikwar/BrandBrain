import { bm25Scores, buildBm25Index } from "./bm25";
import {
  BM25_CANDIDATES,
  FINAL_LIMIT,
  LINEAR_BM25_WEIGHT,
  LINEAR_COSINE_WEIGHT,
  RERANK_BM25_WEIGHT,
  RERANK_COVERAGE_WEIGHT,
  RERANK_POOL,
  RERANK_RRF_WEIGHT,
  VECTOR_CANDIDATES,
} from "./fusion-weights";
import { reciprocalRankFusion } from "./rrf";
import { cardDocument, tokenize } from "./text";

export type RankableCard = {
  id: string;
  concept: string;
  summary: string;
  client_name: string;
  tags?: string[] | null;
  source_id?: string | null;
  source_title?: string | null;
};

export type ScoredCard = RankableCard & {
  score: number;
  similarity?: number;
  bm25?: number;
};

export type RankMode = "bm25" | "vector" | "hybrid" | "linear" | "rerank";

export type RankResult = {
  cards: ScoredCard[];
  mode: RankMode | "abstain";
  degraded: boolean;
};

function byScore(a: ScoredCard, b: ScoredCard): number {
  return b.score - a.score || a.id.localeCompare(b.id);
}

function minMax(value: number, max: number): number {
  if (max <= 0) return 0;
  return Math.max(value, 0) / max;
}

function coverage(query: string, text: string): number {
  const terms = new Set(tokenize(query));
  if (terms.size === 0) return 0;
  const haystack = new Set(tokenize(text));
  let hits = 0;
  for (const term of terms) {
    if (haystack.has(term)) hits += 1;
  }
  return hits / terms.size;
}

function bm25List(cards: RankableCard[], question: string): ScoredCard[] {
  const index = buildBm25Index(cards.map((card) => ({ id: card.id, text: cardDocument(card) })));
  const scores = new Map(bm25Scores(index, question).map((row) => [row.id, row.score]));
  const byId = new Map(cards.map((card) => [card.id, card]));
  return Array.from(scores.entries())
    .filter(([, score]) => score > 0)
    .map(([id, score]) => ({ ...(byId.get(id) as RankableCard), score, bm25: score }))
    .sort(byScore)
    .slice(0, BM25_CANDIDATES);
}

function vectorList(
  hits: Array<RankableCard & { similarity: number }>
): ScoredCard[] {
  return [...hits]
    .filter((hit) => Number.isFinite(hit.similarity))
    .sort((a, b) => b.similarity - a.similarity || a.id.localeCompare(b.id))
    .slice(0, VECTOR_CANDIDATES)
    .map((hit) => ({ ...hit, score: hit.similarity, similarity: hit.similarity }));
}

function attachBm25(cards: ScoredCard[], bm25: Map<string, number>): ScoredCard[] {
  return cards.map((card) => ({ ...card, bm25: bm25.get(card.id) ?? card.bm25 ?? 0 }));
}

export function rankCards(args: {
  cards: RankableCard[];
  question: string;
  mode: RankMode;
  vectorHits?: Array<RankableCard & { similarity: number }>;
  limit?: number;
}): RankResult {
  const limit = args.limit ?? FINAL_LIMIT;
  const lexical = bm25List(args.cards, args.question);
  const vectors = vectorList(args.vectorHits ?? []);
  const bm25ById = new Map(lexical.map((card) => [card.id, card.bm25 ?? card.score]));
  const wantsVector = args.mode !== "bm25";
  const degraded = wantsVector && vectors.length === 0 && args.mode !== "vector";

  if (args.mode === "vector" && vectors.length === 0) {
    return { cards: [], mode: "abstain", degraded: true };
  }

  const mode: RankMode = degraded ? "bm25" : args.mode;
  let ranked: ScoredCard[] = [];

  if (mode === "bm25") {
    ranked = lexical;
  } else if (mode === "vector") {
    ranked = vectors;
  } else if (mode === "hybrid") {
    const fused = reciprocalRankFusion([lexical, vectors]);
    const lookup = new Map<string, RankableCard>([
      ...lexical.map((card) => [card.id, card] as const),
      ...vectors.map((card) => [card.id, card] as const),
    ]);
    ranked = fused.map((hit) => {
      const card = lookup.get(hit.id) as RankableCard;
      const vector = vectors.find((item) => item.id === hit.id);
      return {
        ...card,
        score: hit.score,
        bm25: bm25ById.get(hit.id) ?? 0,
        similarity: vector?.similarity,
      };
    });
  } else if (mode === "linear") {
    ranked = linearBlend(lexical, vectors);
  } else {
    ranked = rerank(lexical, vectors, args.question);
  }

  const top = ranked.sort(byScore).slice(0, limit);
  if (top.length === 0) {
    return { cards: [], mode: "abstain", degraded };
  }
  return { cards: top, mode, degraded };
}

function linearBlend(lexical: ScoredCard[], vectors: ScoredCard[]): ScoredCard[] {
  const maxBm25 = lexical.reduce((max, card) => Math.max(max, card.bm25 ?? card.score), 0);
  const maxCos = vectors.reduce((max, card) => Math.max(max, card.similarity ?? 0), 0);
  const ids = new Set<string>([...lexical.map((card) => card.id), ...vectors.map((card) => card.id)]);
  const lexicalById = new Map(lexical.map((card) => [card.id, card]));
  const vectorById = new Map(vectors.map((card) => [card.id, card]));

  const blended: ScoredCard[] = [];
  for (const id of ids) {
    const card = lexicalById.get(id) ?? vectorById.get(id);
    if (!card) continue;
    const bm25 = minMax(lexicalById.get(id)?.bm25 ?? 0, maxBm25);
    const cosine = minMax(vectorById.get(id)?.similarity ?? 0, maxCos);
    blended.push({
      ...card,
      bm25: lexicalById.get(id)?.bm25 ?? 0,
      similarity: vectorById.get(id)?.similarity,
      score: LINEAR_BM25_WEIGHT * bm25 + LINEAR_COSINE_WEIGHT * cosine,
    });
  }
  return blended;
}

function rerank(lexical: ScoredCard[], vectors: ScoredCard[], question: string): ScoredCard[] {
  const fused = reciprocalRankFusion([lexical, vectors]).slice(0, RERANK_POOL);
  const lookup = new Map<string, RankableCard>([
    ...lexical.map((card) => [card.id, card] as const),
    ...vectors.map((card) => [card.id, card] as const),
  ]);
  const bm25ById = new Map(lexical.map((card) => [card.id, card.bm25 ?? card.score]));
  const vectorById = new Map(vectors.map((card) => [card.id, card.similarity ?? 0]));
  const maxRrf = fused.reduce((max, hit) => Math.max(max, hit.score), 0);
  const poolBm25 = fused.map((hit) => bm25ById.get(hit.id) ?? 0);
  const maxBm25 = poolBm25.reduce((max, score) => Math.max(max, score), 0);

  return fused.map((hit) => {
    const card = lookup.get(hit.id) as RankableCard;
    const bm25 = bm25ById.get(hit.id) ?? 0;
    const score =
      RERANK_RRF_WEIGHT * minMax(hit.score, maxRrf) +
      RERANK_BM25_WEIGHT * minMax(bm25, maxBm25) +
      RERANK_COVERAGE_WEIGHT * coverage(question, cardDocument(card));
    return {
      ...card,
      score,
      bm25,
      similarity: vectorById.get(hit.id),
    };
  });
}

export function cardById(cards: RankableCard[], id: string): RankableCard | undefined {
  return cards.find((card) => card.id === id);
}
