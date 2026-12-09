import { createHash } from "crypto";
import { cardText } from "./embeddings";

export type SeedCard = {
  id: string;
  client_name: string;
  concept: string;
  summary: string;
  tags?: string[];
  source_title?: string;
  source_type?: string;
  source_id?: string;
};

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export function cardTextHash(cards: SeedCard[]): string {
  const lines = [...cards]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((card) => `${card.id}\t${cardText(card)}`);
  return sha256(lines.join("\n"));
}

export function questionTextHash(questions: string[]): string {
  return sha256([...questions].sort().join("\n"));
}
