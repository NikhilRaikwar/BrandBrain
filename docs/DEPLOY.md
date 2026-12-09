# Deploy

BrandBrain is a Next.js 14 app on Supabase (Auth, Postgres, pgvector). The seed demo and the retrieval eval do not need those services.

## Quickstart

```bash
make setup
make test
make eval
make demo
```

`make demo` answers one question from the checked-in corpus with Okapi BM25, or hybrid when the question text matches a golden question exactly. It does not call a language model.

`make dev` serves the app. Sign-in, ingest, and scored copy need `.env.local`. Without Supabase keys the landing page and `/demo` still load; `/api/demo/query` searches the seed corpus.

```bash
docker compose up --build
```

The image builds with placeholder public Supabase values so the build does not require secrets. Pass real values as build args when the browser client must talk to your project. The container copies `evals/` so `/demo` can read the corpus.

## Supabase

1. Create a project and enable the `vector` extension. Migration `004_pgvector.sql` does that.
2. Run `supabase/migrations` in order, including `006_public_limits_and_fts.sql`. Public share links fail closed with HTTP 503 until `query_log.is_public_request` exists.
3. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. The service role key stays on the server. Do not prefix it with `NEXT_PUBLIC_`.
4. Optional: `npx tsx scripts/seed-corpus.ts` loads the fictional corpus into a brain owned by `SEED_USER_ID`. Add `--embed` only when an embedding key is set. Then `npm run backfill:embeddings` fills any card still missing a vector.

`knowledge_cards.embedding` is `vector(1536)`. `embedTexts` rejects any other width. The MiniLM vectors in the eval are 384-d and are never written to that column.

## Model providers

`LLM_PROVIDER` selects the chat client:

| Value | Key | Default model |
| --- | --- | --- |
| `openrouter` | `OPENROUTER_API_KEY` | `openai/gpt-4o-mini` |
| `openai` | `OPENAI_API_KEY` | `gpt-4o-mini` |
| `anthropic` | `ANTHROPIC_API_KEY` | `claude-sonnet-4-5` |

Override the id with `LLM_MODEL`. Chat calls use a timeout, retry on 429 and 5xx, and parse JSON with Zod. A failed extraction does not regex an array out of prose. If generation fails at query time, the route returns an extractive answer that quotes the retrieved cards and cites their ids.

`EMBEDDING_PROVIDER` is `openrouter` or `openai` only. Anthropic does not supply the 1536-d vectors this schema stores.

Logged `cost_usd` uses the gpt-4o-mini rates in `src/lib/pricing.ts` unless both `LLM_INPUT_COST_PER_M_TOKENS` and `LLM_OUTPUT_COST_PER_M_TOKENS` are set. Set them for Anthropic or the public spend cap will not match the invoice. Embedding cost in the cap is `chars/4` times `EMBED_COST_PER_M_TOKENS` (default `0.02`, the published text-embedding-3-small rate). It is an estimate.

## Public brains

`/b/{token}` can be queried without an account. Each public request is refused with HTTP 429 when the share token exceeds 30 questions an hour, the caller hash exceeds 10 an hour, or the brain's public `cost_usd` for the UTC day reaches `$0.25`. The raw IP is not stored. One in-flight request can cross the cap; the next one is refused. Authenticated queries are not on this cap.

## Vercel

Import the repo, set the env vars above, and set `NEXT_PUBLIC_SITE_URL` to the deployment origin. Apply the Supabase migrations before turning a brain public. `output: "standalone"` is enabled for the Docker image and does not change the Vercel build.

## What not to commit

`.env`, `.env.local`, and the service role key. `evals/retrieval/embeddings.json` is model output for the public corpus, not a secret, and CI checks it.
