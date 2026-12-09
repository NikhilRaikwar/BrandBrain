const STOP_WORDS = new Set([
  "a", "an", "the", "and", "or", "but", "if", "then", "else", "of", "for", "to",
  "in", "on", "at", "by", "with", "from", "into", "over", "after", "before",
  "about", "as", "is", "are", "was", "were", "be", "been", "being", "it", "this",
  "that", "these", "those", "what", "which", "who", "whom", "whose", "why", "how",
  "when", "where", "do", "does", "did", "can", "could", "should", "would", "will",
  "just", "than", "too", "very", "not", "no", "nor", "so", "such", "only", "own",
  "same", "other", "your", "you", "we", "our", "they", "their", "i", "me", "my",
  "he", "she", "his", "her", "them", "its", "onto", "per", "via", "vs", "did",
]);

export function normalizeForTokens(text: string): string {
  return text
    .toLowerCase()
    .replace(/[₹$%“”"'’]/g, "")
    .replace(/,/g, "")
    .replace(/[–—]/g, " ");
}

function keepToken(token: string): boolean {
  if (!token) return false;
  if (/\d/.test(token)) return true;
  if (token.length <= 2) return false;
  return !STOP_WORDS.has(token);
}

/** Lowercase tokens. Hyphenated codes stay whole and are also indexed in parts. */
export function tokenize(text: string): string[] {
  const normalized = normalizeForTokens(text);
  const matches = normalized.match(/[a-z0-9]+(?:\.[a-z0-9]+)?(?:-[a-z0-9]+)*/g) ?? [];
  const tokens: string[] = [];
  for (const token of matches) {
    if (token.includes("-")) {
      tokens.push(token);
      for (const part of token.split("-")) {
        if (keepToken(part)) tokens.push(part);
      }
    } else if (keepToken(token)) {
      tokens.push(token);
    }
  }
  return tokens;
}

export function cardDocument(card: {
  client_name?: string | null;
  concept?: string | null;
  summary?: string | null;
  tags?: string[] | null;
  source_title?: string | null;
}): string {
  const tags = card.tags && card.tags.length > 0 ? card.tags.join(" ") : "";
  return [card.client_name, card.concept, card.summary, tags, card.source_title]
    .filter((part) => Boolean(part && String(part).trim()))
    .join(" ");
}
