import fs from "fs";
import path from "path";
import { cardTextHash, questionTextHash, type SeedCard } from "../../src/lib/corpus-hash";
import { FINAL_LIMIT } from "../../src/lib/fusion-weights";
import { legacyKeywordFilter } from "../../src/lib/legacy-keyword";
import { createMemoryBackend, SEED_BRAIN_ID } from "../../src/lib/memory-backend";
import {
  fitAbstainThreshold,
  summarizeRankings,
  type RankingSummary,
  type ThresholdExample,
} from "../../src/lib/metrics";
import type { RankMode } from "../../src/lib/rank";
import { retrieveCards } from "../../src/lib/retrieval";

const root = __dirname;
const MODES: RankMode[] = ["bm25", "vector", "hybrid", "linear", "rerank"];
const PREFERENCE: RankMode[] = ["hybrid", "bm25", "vector", "linear", "rerank"];

type GoldenQuery = {
  id: string;
  split: "train" | "test";
  category: string;
  should_abstain: boolean;
  question: string;
  expected_card_ids: string[];
};

type ModeRun = {
  id: string;
  split: "train" | "test";
  category: string;
  shouldAbstain: boolean;
  rankedIds: string[];
  relevantIds: string[];
  topScore: number | null;
};

function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

function roundSummary(summary: RankingSummary) {
  return {
    queries: summary.queries,
    graded: summary.graded,
    recall_at_5: round6(summary.recallAt5),
    mrr: round6(summary.mrr),
    ndcg_at_5: round6(summary.ndcgAt5),
    precision_at_5: round6(summary.precisionAt5),
    abstention_accuracy: round6(summary.abstentionAccuracy),
  };
}

function loadJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(path.join(root, file), "utf8")) as T;
}

function validate(cards: SeedCard[], queries: GoldenQuery[]) {
  const ids = new Set(cards.map((card) => card.id));
  if (ids.size !== cards.length) throw new Error("Duplicate card ids in corpus.json");
  const queryIds = new Set<string>();
  for (const query of queries) {
    if (queryIds.has(query.id)) throw new Error(`Duplicate query id ${query.id}`);
    queryIds.add(query.id);
    if (query.should_abstain && query.expected_card_ids.length > 0) {
      throw new Error(`${query.id} abstains but lists expected cards`);
    }
    if (!query.should_abstain && query.expected_card_ids.length === 0) {
      throw new Error(`${query.id} is graded but has no expected cards`);
    }
    for (const id of query.expected_card_ids) {
      if (!ids.has(id)) throw new Error(`${query.id} expects missing card ${id}`);
    }
  }
}

async function runMode(
  mode: RankMode,
  cards: SeedCard[],
  queries: GoldenQuery[],
  cardEmbeddings: Record<string, number[]>,
  queryEmbeddings: Record<string, number[]>
): Promise<ModeRun[]> {
  const backend = createMemoryBackend({
    brainId: SEED_BRAIN_ID,
    cards,
    cardEmbeddings,
    queryEmbeddings,
  });
  const runs: ModeRun[] = [];
  for (const query of queries) {
    const result = await retrieveCards(backend, SEED_BRAIN_ID, query.question, {
      mode,
      limit: FINAL_LIMIT,
      allowDegrade: false,
    });
    if (mode !== "bm25" && result.degraded) {
      throw new Error(`${query.id} degraded on ${mode}. The committed query embedding is missing.`);
    }
    runs.push({
      id: query.id,
      split: query.split,
      category: query.category,
      shouldAbstain: query.should_abstain,
      rankedIds: result.cards.map((card) => card.id),
      relevantIds: query.expected_card_ids,
      topScore: result.cards[0]?.score ?? null,
    });
  }
  return runs;
}

function legacyRuns(cards: SeedCard[], queries: GoldenQuery[]): ModeRun[] {
  return queries.map((query) => {
    const ranked = legacyKeywordFilter(cards, query.question).slice(0, FINAL_LIMIT);
    return {
      id: query.id,
      split: query.split,
      category: query.category,
      shouldAbstain: query.should_abstain,
      rankedIds: ranked.map((card) => card.id),
      relevantIds: query.expected_card_ids,
      topScore: ranked.length === 0 ? null : 1,
    };
  });
}

function toExamples(rows: ModeRun[]): ThresholdExample[] {
  return rows.map((row) => ({
    shouldAbstain: row.shouldAbstain,
    topScore: row.topScore,
    rankedIds: row.rankedIds,
    relevantIds: row.relevantIds,
  }));
}

function categoryMetrics(rows: ModeRun[], threshold: number | null) {
  const categories = Array.from(new Set(rows.map((row) => row.category))).sort();
  const out: Record<string, { queries: number; graded: number; recall_at_5: number | null; abstention_accuracy: number }> = {};
  for (const category of categories) {
    const slice = rows.filter((row) => row.category === category);
    const summary = summarizeRankings(toExamples(slice), threshold);
    out[category] = {
      queries: summary.queries,
      graded: summary.graded,
      recall_at_5: summary.graded > 0 ? round6(summary.recallAt5) : null,
      abstention_accuracy: round6(summary.abstentionAccuracy),
    };
  }
  return out;
}

function precisionCeiling(rows: ModeRun[]): number {
  const graded = rows.filter((row) => !row.shouldAbstain);
  if (graded.length === 0) return 0;
  const hits = graded.reduce((sum, row) => sum + Math.min(5, row.relevantIds.length), 0);
  return round6(hits / (graded.length * 5));
}

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function printTable(title: string, rows: Array<{ mode: string; summary: ReturnType<typeof roundSummary>; threshold: number | null }>) {
  console.log(`\n${title}\n`);
  console.log("| Method | Recall@5 | MRR | nDCG@5 | Precision@5 | Abstention accuracy | Gate |");
  console.log("| --- | --- | --- | --- | --- | --- | --- |");
  for (const row of rows) {
    const gate = row.threshold === null ? "none" : row.threshold.toFixed(4);
    console.log(
      `| ${row.mode} | ${percent(row.summary.recall_at_5)} | ${row.summary.mrr.toFixed(3)} | ${row.summary.ndcg_at_5.toFixed(3)} | ${percent(row.summary.precision_at_5)} | ${percent(row.summary.abstention_accuracy)} | ${gate} |`
    );
  }
}

async function main() {
  const checkPath = process.argv.includes("--check")
    ? process.argv[process.argv.indexOf("--check") + 1] || path.join(root, "results.json")
    : null;

  const cards = loadJson<SeedCard[]>("corpus.json");
  const queries = fs
    .readFileSync(path.join(root, "golden.jsonl"), "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as GoldenQuery);
  validate(cards, queries);

  const embeddings = loadJson<{
    model: string;
    dimensions: number;
    card_text_sha256: string;
    query_text_sha256: string;
    cards: Record<string, number[]>;
    queries: Record<string, number[]>;
  }>("embeddings.json");

  const cardHash = cardTextHash(cards);
  const queryHash = questionTextHash(queries.map((query) => query.question));
  if (embeddings.card_text_sha256 !== cardHash || embeddings.query_text_sha256 !== queryHash) {
    throw new Error("embeddings.json does not match the corpus or questions. Run npm run eval:embed.");
  }
  if (embeddings.model !== "Xenova/all-MiniLM-L6-v2" || embeddings.dimensions !== 384) {
    throw new Error("Unexpected embedding model metadata.");
  }

  const byMode = new Map<string, ModeRun[]>();
  byMode.set("legacy_filter", legacyRuns(cards, queries));
  for (const mode of MODES) {
    byMode.set(mode, await runMode(mode, cards, queries, embeddings.cards, embeddings.queries));
  }

  const reportModes = ["legacy_filter", ...MODES];
  const thresholds: Record<string, number | null> = {};
  const trainGated: Record<string, ReturnType<typeof roundSummary>> = {};
  const trainUngated: Record<string, ReturnType<typeof roundSummary>> = {};
  const testGated: Record<string, ReturnType<typeof roundSummary>> = {};
  const testUngated: Record<string, ReturnType<typeof roundSummary>> = {};

  for (const mode of reportModes) {
    const rows = byMode.get(mode) ?? [];
    const train = rows.filter((row) => row.split === "train");
    const test = rows.filter((row) => row.split === "test");
    const threshold = mode === "legacy_filter" ? null : fitAbstainThreshold(toExamples(train));
    thresholds[mode] = threshold;
    trainGated[mode] = roundSummary(summarizeRankings(toExamples(train), threshold));
    trainUngated[mode] = roundSummary(summarizeRankings(toExamples(train), null));
    testGated[mode] = roundSummary(summarizeRankings(toExamples(test), threshold));
    testUngated[mode] = roundSummary(summarizeRankings(toExamples(test), null));
  }

  const trainUngatedChoice = MODES.map((mode) => ({
    mode,
    summary: summarizeRankings(toExamples((byMode.get(mode) ?? []).filter((row) => row.split === "train")), null),
  }));
  const bestTrainRecall = Math.max(...trainUngatedChoice.map((row) => row.summary.recallAt5));
  const eligible = trainUngatedChoice
    .filter((row) => row.summary.recallAt5 >= bestTrainRecall - 0.02)
    .sort((a, b) => b.summary.mrr - a.summary.mrr || PREFERENCE.indexOf(a.mode) - PREFERENCE.indexOf(b.mode));
  const chosenOnTrain = eligible[0]?.mode ?? "hybrid";

  const hybridTest = (byMode.get("hybrid") ?? []).filter((row) => row.split === "test");
  const misses = hybridTest
    .filter((row) => !row.shouldAbstain && summarizeRankings([row], thresholds.hybrid ?? null).recallAt5 < 1)
    .map((row) => ({ id: row.id, category: row.category, top: row.rankedIds.slice(0, 3) }));

  const payload = {
    protocol: {
      corpus: "evals/retrieval/corpus.json",
      questions: "evals/retrieval/golden.jsonl",
      embedding_model: embeddings.model,
      embedding_dimensions: embeddings.dimensions,
      note: "Offline vector scores use committed MiniLM embeddings. Production uses text-embedding-3-small at 1536 dimensions and was not measured here.",
      ranking_depth: FINAL_LIMIT,
      abstain_gate: "Fit on the train split only: abstain when top score <= T. Maximize abstention accuracy, then gated Recall@5. Ties keep the smaller gate.",
      legacy: "Unranked any-token filter in input order. No score gate.",
      selection: "Choose among bm25, vector, hybrid, linear, and rerank on train MRR with no gate, requiring train Recall@5 within 0.02 of the best. Ties prefer hybrid, bm25, vector, linear, rerank. Test numbers are not used to choose.",
    },
    counts: {
      cards: cards.length,
      queries: queries.length,
      train: queries.filter((query) => query.split === "train").length,
      test: queries.filter((query) => query.split === "test").length,
    },
    thresholds,
    train_gated: trainGated,
    train_ungated: trainUngated,
    test_gated: testGated,
    test_ungated: testUngated,
    test_precision_at_5_ceiling: precisionCeiling(hybridTest),
    test_gated_by_category: Object.fromEntries(
      reportModes.map((mode) => [
        mode,
        categoryMetrics((byMode.get(mode) ?? []).filter((row) => row.split === "test"), thresholds[mode] ?? null),
      ])
    ),
    chosen_on_train: chosenOnTrain,
    hybrid_test_misses: misses,
  };

  printTable(
    "Test split, abstain gate fit on train",
    reportModes.map((mode) => ({ mode, summary: testGated[mode], threshold: thresholds[mode] ?? null }))
  );
  printTable(
    "Test split, no abstain gate (ranking only)",
    reportModes.map((mode) => ({ mode, summary: testUngated[mode], threshold: null }))
  );
  console.log(`\nChosen on train (not on test): ${chosenOnTrain}`);
  console.log(`Hybrid test misses (gated recall < 1): ${misses.length}`);

  const comparable = JSON.stringify(payload);
  if (checkPath) {
    const previous = fs.readFileSync(checkPath, "utf8");
    if (JSON.stringify(JSON.parse(previous)) !== JSON.stringify(JSON.parse(comparable))) {
      console.error(`Eval results differ from ${checkPath}.`);
      process.exit(1);
    }
    console.log(`\nChecked ${checkPath}`);
    return;
  }

  fs.writeFileSync(path.join(root, "results.json"), `${JSON.stringify(payload, null, 2)}\n`);
  console.log("\nWrote evals/retrieval/results.json");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
