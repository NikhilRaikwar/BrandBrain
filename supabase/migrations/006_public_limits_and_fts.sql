-- Public share queries are counted and capped from these columns.
alter table query_log add column if not exists is_public_request boolean default false;
alter table query_log add column if not exists requester_hash text;

create index if not exists query_log_public_recent_idx
  on query_log (brain_id, created_at desc)
  where is_public_request = true;

-- Generated tsvector for a future candidate-generation path.
-- The shipped ranker is in-process Okapi BM25 (src/lib/bm25.ts), not ts_rank_cd.
-- Postgres full-text rank is cover density, so it is not used as the BM25 baseline.
alter table knowledge_cards add column if not exists search_vector tsvector
  generated always as (
    to_tsvector(
      'english',
      coalesce(concept, '') || ' ' ||
      coalesce(summary, '') || ' ' ||
      coalesce(client_name, '') || ' ' ||
      coalesce(array_to_string(tags, ' '), '')
    )
  ) stored;

create index if not exists knowledge_cards_search_idx
  on knowledge_cards using gin (search_vector);
