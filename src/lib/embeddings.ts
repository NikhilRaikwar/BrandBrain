import { cardDocument } from "./text";
import { getEmbeddingModel } from "./llm";
import { loadConfig } from "./config";

export const OPENROUTER_EMBED_MODEL =
  process.env.OPENROUTER_EMBED_MODEL ?? "openai/text-embedding-3-small";

const BATCH_SIZE = 32;
const MAX_CHARS = 8000;

function sanitizeText(text: string): string {
  const trimmed = (text || "").trim();
  if (!trimmed) {
    return "empty";
  }
  return trimmed.slice(0, MAX_CHARS);
}

export function cardText(card: {
  client_name?: string | null;
  concept?: string | null;
  summary?: string | null;
  tags?: string[] | null;
  source_title?: string | null;
}): string {
  return cardDocument(card);
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (!texts || texts.length === 0) {
    return [];
  }

  const model = getEmbeddingModel(loadConfig());
  const sanitized = texts.map(sanitizeText);
  const results: number[][] = [];

  for (let i = 0; i < sanitized.length; i += BATCH_SIZE) {
    const batch = sanitized.slice(i, i + BATCH_SIZE);
    const batchEmbeddings = await model.embed(batch);
    results.push(...batchEmbeddings);
  }

  return results;
}
