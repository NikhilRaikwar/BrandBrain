export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function rankByCosine<T extends { id: string }>(
  items: T[],
  vectors: Map<string, number[]>,
  query: number[],
  limit: number
): Array<T & { similarity: number }> {
  return items
    .map((item) => {
      const vector = vectors.get(item.id);
      const similarity = vector ? cosineSimilarity(query, vector) : Number.NEGATIVE_INFINITY;
      return { ...item, similarity };
    })
    .filter((item) => Number.isFinite(item.similarity))
    .sort((a, b) => b.similarity - a.similarity || a.id.localeCompare(b.id))
    .slice(0, limit);
}
