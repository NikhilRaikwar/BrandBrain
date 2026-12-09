import { SupabaseClient } from "@supabase/supabase-js";
import {
  FINAL_LIMIT,
  PRODUCTION_RETRIEVAL_MODE,
  VECTOR_CANDIDATES,
} from "./fusion-weights";
import { getEmbeddingModel } from "./llm";
import { logEvent } from "./log";
import { rankCards, type RankableCard, type RankMode, type ScoredCard } from "./rank";

export type { RankableCard, RankMode, ScoredCard };
export type RetrievedCard = ScoredCard;

export type RetrievalMode = RankMode | "abstain";

export interface RetrievalBackend {
  listCards(brainId: string): Promise<RankableCard[]>;
  embedQuery(text: string): Promise<number[] | null>;
  vectorSearch(
    brainId: string,
    embedding: number[],
    limit: number
  ): Promise<Array<RankableCard & { similarity: number }>>;
}

export async function retrieveCards(
  backend: RetrievalBackend,
  brainId: string,
  question: string,
  options: {
    limit?: number;
    mode?: RankMode;
    minSimilarity?: number;
    allowDegrade?: boolean;
  } = {}
): Promise<{
  cards: RetrievedCard[];
  retrievalMode: RetrievalMode;
  degraded: boolean;
  latencyMs: number;
  embedAttempted: boolean;
}> {
  const started = Date.now();
  const requested = options.mode ?? PRODUCTION_RETRIEVAL_MODE;
  const allowDegrade = options.allowDegrade ?? true;
  const cards = await backend.listCards(brainId);

  let vectorHits: Array<RankableCard & { similarity: number }> = [];
  let embedAttempted = false;
  let vectorFailed = false;

  if (requested !== "bm25") {
    try {
      const embedding = await backend.embedQuery(question);
      if (embedding && embedding.length > 0) {
        embedAttempted = true;
        vectorHits = await backend.vectorSearch(brainId, embedding, VECTOR_CANDIDATES);
        if (options.minSimilarity !== undefined) {
          vectorHits = vectorHits.filter((hit) => hit.similarity >= (options.minSimilarity as number));
        }
      }
    } catch (error) {
      vectorFailed = true;
      embedAttempted = true;
      logEvent("warn", "retrieval.vector_degraded", {
        brainId,
        message: error instanceof Error ? error.message : "vector search failed",
      });
      if (!allowDegrade || requested === "vector") throw error;
    }
  }

  const ranked = rankCards({
    cards,
    question,
    mode: vectorFailed ? "bm25" : requested,
    vectorHits,
    limit: options.limit ?? FINAL_LIMIT,
  });

  const latencyMs = Date.now() - started;
  if (vectorFailed || ranked.degraded) {
    logEvent("warn", "retrieval.degraded", {
      brainId,
      requested,
      mode: ranked.mode,
      latencyMs,
    });
  }

  return {
    cards: ranked.cards,
    retrievalMode: ranked.mode,
    degraded: vectorFailed || ranked.degraded,
    latencyMs,
    embedAttempted,
  };
}

export function createSupabaseRetrievalBackend(supabase: SupabaseClient): RetrievalBackend {
  return {
    async listCards(brainId: string) {
      const pageSize = 1000;
      const rows: RankableCard[] = [];
      for (let from = 0; ; from += pageSize) {
        const { data, error } = await supabase
          .from("knowledge_cards")
          .select("id, concept, summary, client_name, tags, source_id")
          .eq("brain_id", brainId)
          .order("id", { ascending: true })
          .range(from, from + pageSize - 1);
        if (error) throw new Error(error.message);
        rows.push(...((data ?? []) as RankableCard[]));
        if (!data || data.length < pageSize) break;
      }
      return rows;
    },
    async embedQuery(text: string) {
      const [vector] = await getEmbeddingModel().embed([text.slice(0, 8000)]);
      return vector ?? null;
    },
    async vectorSearch(brainId: string, embedding: number[], limit: number) {
      const { data, error } = await supabase.rpc("match_cards", {
        p_brain_id: brainId,
        p_embedding: embedding,
        p_limit: limit,
      });
      if (error) throw new Error(error.message);
      return (data ?? []) as Array<RankableCard & { similarity: number }>;
    },
  };
}
