import { tokenize } from "./text";

/** Okapi BM25. Frozen before the offline measurement; not fit on the golden set. */
export const BM25_K1 = 1.2;
export const BM25_B = 0.75;

export type Bm25Doc = {
  id: string;
  tf: Map<string, number>;
  length: number;
};

export type Bm25Index = {
  k1: number;
  b: number;
  docCount: number;
  avgdl: number;
  docs: Bm25Doc[];
  df: Map<string, number>;
};

export function buildBm25Index(
  docs: Array<{ id: string; text: string }>,
  params: { k1?: number; b?: number } = {}
): Bm25Index {
  const k1 = params.k1 ?? BM25_K1;
  const b = params.b ?? BM25_B;
  const df = new Map<string, number>();
  const indexed: Bm25Doc[] = docs.map((doc) => {
    const tokens = tokenize(doc.text);
    const tf = new Map<string, number>();
    for (const token of tokens) {
      tf.set(token, (tf.get(token) ?? 0) + 1);
    }
    for (const term of tf.keys()) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
    return { id: doc.id, tf, length: tokens.length };
  });

  const totalLength = indexed.reduce((sum, doc) => sum + doc.length, 0);
  const avgdl = indexed.length > 0 ? Math.max(totalLength / indexed.length, 1e-9) : 1;

  return { k1, b, docCount: indexed.length, avgdl, docs: indexed, df };
}

/** Lucene-style non-negative IDF. Terms missing from the corpus contribute nothing. */
export function bm25Idf(docCount: number, docFreq: number): number {
  return Math.log(1 + (docCount - docFreq + 0.5) / (docFreq + 0.5));
}

export function bm25Scores(
  index: Bm25Index,
  query: string
): Array<{ id: string; score: number }> {
  const queryTerms = new Set(tokenize(query));
  return index.docs
    .map((doc) => {
      let score = 0;
      for (const term of queryTerms) {
        const tf = doc.tf.get(term);
        const docFreq = index.df.get(term);
        if (!tf || !docFreq) continue;
        const idf = bm25Idf(index.docCount, docFreq);
        const denom =
          tf + index.k1 * (1 - index.b + index.b * (doc.length / index.avgdl));
        score += idf * ((tf * (index.k1 + 1)) / denom);
      }
      return { id: doc.id, score };
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}
