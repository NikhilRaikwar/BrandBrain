export function recallAtK(retrieved: string[], relevant: string[], k: number): number {
  if (relevant.length === 0) return 0;
  const top = new Set(retrieved.slice(0, k));
  const hits = relevant.filter((id) => top.has(id)).length;
  return hits / relevant.length;
}

export function precisionAtK(retrieved: string[], relevant: string[], k: number): number {
  if (k <= 0) return 0;
  const relevantSet = new Set(relevant);
  const hits = retrieved.slice(0, k).filter((id) => relevantSet.has(id)).length;
  return hits / k;
}

export function reciprocalRank(retrieved: string[], relevant: string[]): number {
  const relevantSet = new Set(relevant);
  const index = retrieved.findIndex((id) => relevantSet.has(id));
  return index === -1 ? 0 : 1 / (index + 1);
}

export function ndcgAtK(retrieved: string[], relevant: string[], k: number): number {
  if (relevant.length === 0 || k <= 0) return 0;
  const relevantSet = new Set(relevant);
  const gains = retrieved.slice(0, k).map((id) => (relevantSet.has(id) ? 1 : 0));
  const dcg = gains.reduce<number>((sum, gain, index) => sum + gain / Math.log2(index + 2), 0);
  const idealCount = Math.min(k, relevant.length);
  let idcg = 0;
  for (let index = 0; index < idealCount; index++) {
    idcg += 1 / Math.log2(index + 2);
  }
  return idcg === 0 ? 0 : dcg / idcg;
}

export type ThresholdExample = {
  shouldAbstain: boolean;
  topScore: number | null;
  rankedIds: string[];
  relevantIds: string[];
};

export function applyScoreGate(example: ThresholdExample, threshold: number | null): string[] {
  if (example.topScore === null) return [];
  if (threshold !== null && example.topScore <= threshold) return [];
  return example.rankedIds;
}

function abstentionAccuracy(examples: ThresholdExample[], threshold: number | null): number {
  if (examples.length === 0) return 0;
  let correct = 0;
  for (const example of examples) {
    const abstained = applyScoreGate(example, threshold).length === 0;
    if (abstained === example.shouldAbstain) correct += 1;
  }
  return correct / examples.length;
}

function gatedRecall(examples: ThresholdExample[], threshold: number | null): number {
  const graded = examples.filter((example) => !example.shouldAbstain);
  if (graded.length === 0) return 0;
  const total = graded.reduce(
    (sum, example) => sum + recallAtK(applyScoreGate(example, threshold), example.relevantIds, 5),
    0
  );
  return total / graded.length;
}

/**
 * Fit an abstain gate on the train split only.
 * Abstain when the top score is missing or <= T.
 * Maximize abstention accuracy, then gated Recall@5.
 * Candidates are tried from no-gate, then ascending scores, so ties keep the smaller gate.
 */
export function fitAbstainThreshold(examples: ThresholdExample[]): number | null {
  const scores = examples
    .map((example) => example.topScore)
    .filter((score): score is number => score !== null && Number.isFinite(score));
  const candidates: Array<number | null> = [null, ...Array.from(new Set(scores)).sort((a, b) => a - b)];

  let bestT: number | null = null;
  let bestAcc = -1;
  let bestRec = -1;
  for (const threshold of candidates) {
    const accuracy = abstentionAccuracy(examples, threshold);
    const recall = gatedRecall(examples, threshold);
    if (accuracy > bestAcc + 1e-9 || (Math.abs(accuracy - bestAcc) <= 1e-9 && recall > bestRec + 1e-9)) {
      bestT = threshold;
      bestAcc = accuracy;
      bestRec = recall;
    }
  }
  return bestT;
}

export type RankingSummary = {
  queries: number;
  graded: number;
  recallAt5: number;
  mrr: number;
  ndcgAt5: number;
  precisionAt5: number;
  abstentionAccuracy: number;
};

export function summarizeRankings(
  rows: Array<{
    shouldAbstain: boolean;
    rankedIds: string[];
    relevantIds: string[];
    topScore: number | null;
  }>,
  threshold: number | null
): RankingSummary {
  let recall = 0;
  let mrr = 0;
  let ndcg = 0;
  let precision = 0;
  let graded = 0;
  let abstainCorrect = 0;

  for (const row of rows) {
    const returned = applyScoreGate(row, threshold);
    const abstained = returned.length === 0;
    if (abstained === row.shouldAbstain) abstainCorrect += 1;
    if (row.shouldAbstain) continue;
    graded += 1;
    recall += recallAtK(returned, row.relevantIds, 5);
    mrr += reciprocalRank(returned, row.relevantIds);
    ndcg += ndcgAtK(returned, row.relevantIds, 5);
    precision += precisionAtK(returned, row.relevantIds, 5);
  }

  const denom = graded > 0 ? graded : 1;
  return {
    queries: rows.length,
    graded,
    recallAt5: graded > 0 ? recall / denom : 0,
    mrr: graded > 0 ? mrr / denom : 0,
    ndcgAt5: graded > 0 ? ndcg / denom : 0,
    precisionAt5: graded > 0 ? precision / denom : 0,
    abstentionAccuracy: rows.length > 0 ? abstainCorrect / rows.length : 0,
  };
}
