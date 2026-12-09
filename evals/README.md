# Evaluation

This directory is the measurement for BrandBrain's retriever. It does not call a hosted model and it does not read a private database.

## What is measured

`npm run eval` scores five rankers, plus the old unranked keyword filter, on a checked-in corpus of fictional agency cards (`retrieval/corpus.json`) and labeled questions (`retrieval/golden.jsonl`).

Questions are written before the run and tagged `train` or `test`. The test split is not used to set the abstain gate or to choose a ranker.

For each non-abstaining question the relevant set is one or more card ids. Metrics on that set, after the gate:

- Recall@5: fraction of relevant cards inside the top 5 of the list the generator would see (depth 8).
- MRR: reciprocal rank of the first relevant card, or 0 if it is missing.
- nDCG@5: binary gain.
- Precision@5: relevant cards in the top 5, divided by 5. Empty slots count as misses.
- Abstention accuracy: a query abstains when the list is empty or its top score is `<= T`. `T` is chosen on train only.

The old filter has no score. It abstains only when no card contains a query token, and the surviving cards stay in corpus order.

## How a number is produced

1. Card text is `client + concept + summary + tags + source title`, the same `cardText` helper production uses for new embeddings.
2. Vectors are `Xenova/all-MiniLM-L6-v2`, mean-pooled and L2-normalized, 384 dimensions, committed in `retrieval/embeddings.json`.
3. `npm run eval` refuses to run if the sha256 of the card text or the questions does not match that file. Regenerate with `npm run eval:embed` (downloads the model, needs network, not used in CI).
4. Every learned ranker calls `retrieveCards` on an in-memory backend. That is the same function `/api/query` calls. The legacy row does not: it exists to show what the previous baseline actually did.
5. Okapi BM25 uses `k1=1.2`, `b=0.75`. RRF uses `k=60`. Linear blend is `0.5 * minmax(BM25) + 0.5 * minmax(cosine)`. The feature reranker rescores the RRF top 20 as `0.45 * minmax(RRF) + 0.25 * minmax(BM25) + 0.30 * token coverage`. Those weights were written down before this measurement and are not fit on the golden set.
6. The abstain gate maximizes train abstention accuracy, then train gated Recall@5. Ties keep the smaller gate.
7. The recommended ranker maximizes train MRR with no gate, among modes whose train Recall@5 is within 0.02 of the best. Ties prefer hybrid, then BM25, then vector, then linear, then rerank.

`results.json` is the output of that command. `npm run eval -- --check evals/retrieval/results.json` exits 1 if a fresh run disagrees. CI runs the check.

## What this is not

- It is not the production embedding. Production stores `text-embedding-3-small` (1536-d) in pgvector and drops vector hits below cosine 0.25. That floor was not calibrated on this corpus. `npm run eval:live` does not invent a score when Supabase or an embedding key is missing.
- MiniLM cosine is not comparable to OpenAI cosine. Do not copy the fitted gate into production.
- One person wrote the cards, the questions, and the blend weights. The split stops the gate and the choice from seeing the test questions. It does not make the set an independent customer benchmark.
- Near-domain abstains (a real client, a fact the corpus does not contain) are in the set on purpose. Far-domain abstains are easy for any lexical system.
- `npm run eval:answers` scores hand-written citation fixtures. It checks the scorer. It is not a model faithfulness result. A live judge is skipped unless a provider key is present, and even then this build does not report a model number it did not compute.

## Answer citations

Production asks the model for card ids and drops any id that was not in the retrieved set. The sources array is those validated cards, not the titles of everything that was retrieved. The lexical faithfulness function used on fixtures is overlap with the cited card, not natural-language inference.
