/** Reciprocal rank fusion. k=60 is the Cormack et al. constant, not fit here. */
export const RRF_K = 60;

export function reciprocalRankFusion<T extends { id: string }>(
  lists: T[][],
  k = RRF_K
): Array<T & { score: number }> {
  const scoreMap = new Map<string, { item: T; score: number }>();

  for (const list of lists) {
    list.forEach((item, index) => {
      const add = 1 / (k + index + 1);
      const current = scoreMap.get(item.id);
      if (current) {
        current.score += add;
      } else {
        scoreMap.set(item.id, { item: { ...item }, score: add });
      }
    });
  }

  return Array.from(scoreMap.values())
    .sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id))
    .map(({ item, score }) => ({ ...item, score }));
}
