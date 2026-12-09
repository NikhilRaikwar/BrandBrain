/**
 * Blend weights frozen before any offline measurement.
 * They were not grid-searched on the golden set. Do not retune them against it.
 */
export const LINEAR_BM25_WEIGHT = 0.5;
export const LINEAR_COSINE_WEIGHT = 0.5;

export const RERANK_POOL = 20;
export const RERANK_RRF_WEIGHT = 0.45;
export const RERANK_BM25_WEIGHT = 0.25;
export const RERANK_COVERAGE_WEIGHT = 0.3;

export const VECTOR_CANDIDATES = 20;
export const BM25_CANDIDATES = 50;
export const FINAL_LIMIT = 8;

/** Floor used for OpenAI text-embedding-3-small in production. Not calibrated on the MiniLM eval. */
export const OPENAI_MIN_COSINE = 0.25;

export const EMBEDDING_DIMENSIONS = 1536;

/**
 * Chosen before measurement. The eval may recommend a different mode from the
 * train split; production stays here until that rule is applied by hand.
 */
export const PRODUCTION_RETRIEVAL_MODE = "hybrid" as const;
