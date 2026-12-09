import { createHash } from "crypto";
import fs from "fs";
import path from "path";
import { loadEnvConfig } from "@next/env";
import { createClient } from "@supabase/supabase-js";
import { cardText } from "../src/lib/embeddings";
import type { SeedCard } from "../src/lib/corpus-hash";

loadEnvConfig(process.cwd());

const NAMESPACE = "6ba7b811-9dad-11d1-80b4-00c04fd430c8";

function uuidv5(name: string): string {
  const namespace = Buffer.from(NAMESPACE.replace(/-/g, ""), "hex");
  const hash = createHash("sha1").update(namespace).update(name).digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const userId = process.env.SEED_USER_ID;
  if (!url || !key || !userId) {
    console.log("SKIP seed: set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and SEED_USER_ID.");
    process.exit(0);
  }

  const cards = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "evals/retrieval/corpus.json"), "utf8")
  ) as SeedCard[];
  const admin = createClient(url, key, { auth: { persistSession: false } });
  const brainId = uuidv5("brandbrain:seed-brain");

  const { error: brainError } = await admin.from("brains").upsert(
    {
      id: brainId,
      user_id: userId,
      name: "BrandBrain Seed Corpus",
      description: "Fictional agencies used by the checked-in retrieval eval.",
      docs_ingested: new Set(cards.map((card) => card.source_id)).size,
      concepts_extracted: cards.length,
    },
    { onConflict: "id" }
  );
  if (brainError) throw new Error(brainError.message);

  const sources = new Map<string, { id: string; title: string; source_type: string; client_name: string }>();
  for (const card of cards) {
    const sourceKey = card.source_id || card.source_title || card.id;
    if (sources.has(sourceKey)) continue;
    sources.set(sourceKey, {
      id: uuidv5(`brandbrain:source:${sourceKey}`),
      title: card.source_title || sourceKey,
      source_type: card.source_type || "brand_guide",
      client_name: card.client_name,
    });
  }

  const { error: sourceError } = await admin.from("raw_sources").upsert(
    Array.from(sources.entries()).map(([key, source]) => ({
      id: source.id,
      brain_id: brainId,
      title: source.title,
      content: `Seed source ${key}. Card text is stored on knowledge_cards.`,
      source_type: source.source_type,
      client_name: source.client_name,
    })),
    { onConflict: "id" }
  );
  if (sourceError) throw new Error(sourceError.message);

  const { error: cardError } = await admin.from("knowledge_cards").upsert(
    cards.map((card) => ({
      id: uuidv5(`brandbrain:card:${card.id}`),
      brain_id: brainId,
      source_id: sources.get(card.source_id || card.source_title || card.id)?.id,
      concept: card.concept,
      summary: card.summary,
      client_name: card.client_name,
      tags: card.tags ?? [],
    })),
    { onConflict: "id" }
  );
  if (cardError) throw new Error(cardError.message);

  console.log(`Seeded brain ${brainId} with ${cards.length} cards.`);
  console.log("Embeddings were not written. Run npm run backfill:embeddings with a provider key.");
  console.log(`cardText sample: ${cardText(cards[0]).slice(0, 80)}`);
  if (process.argv.includes("--embed")) {
    console.log("--embed is reserved. Use npm run backfill:embeddings so dimension checks stay in one place.");
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
