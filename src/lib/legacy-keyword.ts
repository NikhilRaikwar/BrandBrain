/**
 * The previous "baseline": an unranked any-token filter.
 * Order is the input order (the old route sorted by created_at, then filtered).
 * Kept so the eval can show what that number was measuring. Not used in production.
 */
const STOP_WORDS = new Set([
  "what", "when", "where", "why", "how", "the", "and", "for", "with",
  "this", "that", "from", "into", "about", "your", "what's", "whats",
  "is", "are", "was", "were",
]);

export function legacyExtractTokens(question: string): string[] {
  return Array.from(
    new Set(
      (question.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(
        (token) => token.length > 2 && !STOP_WORDS.has(token)
      )
    )
  );
}

export function legacyKeywordFilter<
  T extends { concept: string; summary: string; client_name: string; tags?: string[] | null },
>(cards: T[], question: string): T[] {
  const tokens = legacyExtractTokens(question);
  if (tokens.length === 0) return cards.slice();

  return cards.filter((card) => {
    const haystack = [card.concept, card.summary, card.client_name, ...(card.tags ?? [])]
      .join(" ")
      .toLowerCase();
    return tokens.some((token) => haystack.includes(token));
  });
}
