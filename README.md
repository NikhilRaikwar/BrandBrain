# BrandBrain

Agencies lose the reasoning behind a campaign when the person who ran it leaves. BrandBrain is a company memory: it ingests briefs and brand rules, answers questions with card-level citations, and scores new copy against that client's own past work.

This repository is the retrieval system, not a demo video. The numbers below were produced by `npm run eval` on a corpus that is checked in. An earlier README reported 90.5% Recall@5. That figure is withdrawn: the labels were private Supabase ids, the "keyword baseline" was an unranked any-token filter, and the eval did not call the route that serves users.

## Results

Test split, 32 questions (27 graded, 5 abstentions) on 72 fictional cards. The abstain gate is fit on the other 32 questions and then frozen. Vectors are committed `all-MiniLM-L6-v2` embeddings (384-d), not the production `text-embedding-3-small` model. No production-embedding number is claimed here; `npm run eval:live` refuses to invent one without your database.

| Method | Recall@5 | MRR | nDCG@5 | Precision@5 | Abstention accuracy |
| --- | ---: | ---: | ---: | ---: | ---: |
| Legacy any-token filter | 37.0% | 0.217 | 0.235 | 8.1% | 84.4% |
| Okapi BM25 | 98.1% | 0.957 | 0.953 | 21.5% | 93.8% |
| Vector (MiniLM cosine) | 100% | 0.963 | 0.967 | 22.2% | 87.5% |
| Hybrid RRF (shipped) | 98.1% | 0.981 | 0.972 | 21.5% | 90.6% |
| Linear blend, weights frozen | 100% | 0.957 | 0.962 | 22.2% | 93.8% |
| RRF plus coverage rerank | 98.1% | 0.957 | 0.953 | 21.5% | 90.6% |

Precision@5 looks low because almost every graded question has one relevant card, so a perfect top-1 scores 1/5. The ceiling on this split is 22.2%. Vector and the linear blend hit that ceiling. Hybrid misses one relevant card (`q-multi-05`, the Mira formula card, crowded out by other clients' price cards) and otherwise matches it.

The shipped ranker is hybrid because of a rule fixed before the run, applied to the **train** split only: among modes whose train Recall@5 is within 0.02 of the best, pick the highest train MRR. Train Recall@5 is 1.00 for hybrid and the linear blend, and 0.963 for vector, so vector is outside the band even though its train MRR (0.920) is higher than hybrid's (0.909). Hybrid's train MRR beats the linear blend (0.896). Test MRR was not used to choose. The coverage reranker, with weights written down beforehand, did not win.

On the test gate, hybrid abstains on both far-domain questions and on none of the three near-domain ones (a real client, a fact the corpus does not contain). BM25 abstains on one of those three. Details, gates, and the miss list are in `evals/retrieval/results.json`. The protocol is in `evals/README.md`.

Answer faithfulness was **not** measured on a model. `npm run eval:answers` only checks the citation scorer against three hand-written fixtures (a supported citation, a made-up id, and a retrieved but irrelevant id). There is no API key in this environment.

## Architecture

```mermaid
flowchart TD
  Q[Question] --> R[retrieveCards]
  R --> B[Okapi BM25 over the brain]
  R --> V[Cosine top 20]
  V -->|provider error or no vector| D[Degrade to BM25 and log it]
  B --> F[Reciprocal rank fusion k=60]
  V --> F
  F --> G{Any card?}
  G -->|No| AB[Abstain, no model call]
  G -->|Top 8| M[Chat model, JSON plus Zod]
  M -->|schema or provider failure| E[Extractive answer quoting those cards]
  M --> C[Keep cited ids that were retrieved]
  E --> C
  C --> L[query_log: mode, latency, validated ids, estimated USD]
```

`/api/query` and the eval both call `retrieveCards`. Ingest and scoring call the same chat client, which is OpenRouter, OpenAI, or Anthropic behind `LLM_PROVIDER`. Public share links are counted in Postgres and rejected at 30 questions an hour per token, 10 per caller hash, or $0.25 of estimated spend per UTC day.

## Quickstart

```bash
make setup
make test
make eval
make demo
```

`make eval` and `make demo` need no API keys. The demo ranks the seed corpus, cites card ids, and abstains when the top score is at or below the train-fitted hybrid gate in `evals/retrieval/results.json`. It does not call a model. That gate misses some questions; the page then shows the nearest cards and says they may not contain the answer.

```bash
cp .env.example .env.local
make dev
```

Sign-in and ingest need Supabase and a model key. Deploy steps, the 1536-dimension constraint, and the spend cap are in `docs/DEPLOY.md`. `docker compose up --build` serves the app with the seed demo and placeholder public env.

## Design decisions

- **BM25 is in process, not `ts_rank_cd`.** Postgres full-text rank is cover density. Okapi BM25 (`k1=1.2`, `b=0.75`) is the lexical ranker in tests, the eval, and production, so those three cannot drift. A generated `tsvector` and GIN index ship in migration 006 for later candidate generation. Nothing reads them yet.
- **Hybrid is RRF with k=60**, not a tuned sum. A 0.5/0.5 linear blend and a coverage rerank are measured with weights that were not fit on this set. They did not replace RRF under the train rule.
- **The offline vector space is MiniLM on purpose.** CI has to run without a key. Production embeddings stay 1536-d in pgvector, and a different width is rejected before it is written. The eval's cosine gate is not copied into production. Production still drops OpenAI hits below 0.25, and that floor was not re-measured here.
- **Citations are ids, then a filter.** The model must return `cited_ids`. Ids outside the retrieved set are stripped. The UI lists the cards that survived, not every title that was retrieved. If the model call fails, the route quotes the top cards and cites those ids, and says it did so (`answer_mode: extractive`).
- **Extraction is Zod.** A single markdown fence is unwrapped. A JSON array buried in prose is not. If the schema still fails, the source row stays (it is not edited after insert) and no cards are written.
- **The public cap fails closed.** If migration 006 is missing, share-link queries return 503 instead of running uncapped. The stored caller id is a hash.

## Failure modes

- Near-domain abstention is the open problem. Hybrid's test gate caught 0 of 3 questions that name a real client and ask for something the corpus does not contain. The train question about the capital of Mars is also above the gate: its top hybrid score was 0.032 against a gate of 0.0307, because the word "distance" matches a headline rule. The seed page shows those nearest cards and says they may not contain the answer. The two far-domain test questions (Starship, Airbus) do abstain on that page.
- `q-multi-05` asks for Mira's ingredients and the 30ml price. The price card is ranked first. The formula card is outside the top 5, behind other brands' price cards.
- The legacy filter can fail a far-domain abstain when a short token such as "use" appears in the question and in ordinary cards. That is why its Recall@5 on this set is 37%, not a number to beat by 80 points.
- One author wrote the cards, the questions, and the blend weights. The split keeps the gate and the choice off the test questions. It is not a customer benchmark and it is not a second annotator.
- Logged dollars use the gpt-4o-mini rate card unless you set both cost env vars. An Anthropic deployment that skips them will undercount the cap. Embedding dollars are `chars/4` times the published small-embedding rate, not an invoice.
- A request already in flight can cross the daily cap. The next one is refused. Authenticated traffic is not on this cap.
- Lexical faithfulness on the fixtures is token overlap with the cited card. It is not entailment, and it was not run on model output.

## What I'd do next

- Score a cross-encoder reranker on this same split before changing the shipped ranker. The frozen coverage rerank lost; I would not add one that has not been measured.
- Run `eval:live` after seeding a Supabase brain with `scripts/seed-corpus.ts` and the 1536-d embedder, and publish that table beside this one.
- Add an answer eval that checks citation validity and an entailment judge on a held-out slice, with the key and the spend printed.
- Replace the single top-score abstain gate for near-domain questions with a margin between the top card and the top card of a different client, fit on train only.
- Turn the GIN index on once a brain is large enough that scoring every card is the wrong candidate generator.
- Have someone else relabel the golden set before quoting it outside this repo.

## Reproduce

```bash
npm ci
npm test
npm run typecheck
npm run eval -- --check evals/retrieval/results.json
npm run eval:answers
```

CI runs those four. `npm run eval:embed` rebuilds `evals/retrieval/embeddings.json` with MiniLM and is not part of CI. Change a card or a question and the hash check fails until you regenerate.

The corpus is six fictional clients (Lumen, Saffron, Northline, Harbor, Kite, Mira). Labels are stable ids such as `lumen-p5-ctr`, not database uuids.
