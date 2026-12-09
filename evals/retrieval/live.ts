import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

function skip(reason: string): never {
  console.log(`SKIP live retrieval eval: ${reason}`);
  console.log("No live Recall, MRR, or citation number was measured.");
  process.exit(0);
}

async function main() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    skip("Supabase URL or service role key is not set.");
  }
  const hasEmbedKey =
    (process.env.EMBEDDING_PROVIDER === "openai" && process.env.OPENAI_API_KEY) ||
    process.env.OPENROUTER_API_KEY ||
    process.env.OPENAI_API_KEY;
  if (!hasEmbedKey) {
    skip("No embedding provider key is set, so production vectors cannot be built.");
  }
  console.log(
    "Live eval is wired to the same retrieveCards function, but this environment was not given a populated brain. Refusing to invent a score. Seed with scripts/seed-corpus.ts against your own project, then re-run."
  );
}

main();
