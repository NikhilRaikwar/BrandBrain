const CITATION_PATTERN = /\[c:([A-Za-z0-9_-]+)\]/g;

export function extractCitationIds(text: string): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(CITATION_PATTERN)) {
    const id = match[1];
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

export function validateCitations(
  citedIds: string[],
  retrievedIds: string[]
): { valid: string[]; rejected: string[] } {
  const allowed = new Set(retrievedIds);
  const valid: string[] = [];
  const rejected: string[] = [];
  const seen = new Set<string>();
  for (const id of citedIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    if (allowed.has(id)) valid.push(id);
    else rejected.push(id);
  }
  return { valid, rejected };
}

export function stripInvalidCitations(answer: string, validIds: Set<string>): string {
  return answer.replace(CITATION_PATTERN, (marker, id: string) => (validIds.has(id) ? marker : "")).replace(/[ \t]{2,}/g, " ").trim();
}

export type CitationScore = {
  cited: number;
  groundedPrecision: number;
  goldPrecision: number;
  goldRecall: number;
};

/** goldPrecision treats a cited id as correct only when it is in the labeled relevant set. */
export function scoreCitations(args: {
  citedIds: string[];
  retrievedIds: string[];
  relevantIds: string[];
}): CitationScore {
  const cited = Array.from(new Set(args.citedIds));
  const retrieved = new Set(args.retrievedIds);
  const relevant = new Set(args.relevantIds);
  if (cited.length === 0) {
    return {
      cited: 0,
      groundedPrecision: 0,
      goldPrecision: 0,
      goldRecall: args.relevantIds.length === 0 ? 1 : 0,
    };
  }
  const grounded = cited.filter((id) => retrieved.has(id)).length;
  const gold = cited.filter((id) => relevant.has(id)).length;
  const goldHit = args.relevantIds.filter((id) => cited.includes(id)).length;
  return {
    cited: cited.length,
    groundedPrecision: grounded / cited.length,
    goldPrecision: gold / cited.length,
    goldRecall: args.relevantIds.length === 0 ? 1 : goldHit / args.relevantIds.length,
  };
}

export type FaithfulnessScore = {
  countedSentences: number;
  supportedSentences: number;
  score: number | null;
};

/**
 * Lexical support proxy, not entailment.
 * Sentences with fewer than 3 content tokens are ignored.
 * A counted sentence is supported when it cites a provided card and at least
 * two of its content tokens appear in that card.
 */
export function lexicalFaithfulness(
  answer: string,
  cards: Array<{ id: string; text: string }>
): FaithfulnessScore {
  const cardTokens = new Map(cards.map((card) => [card.id, new Set(tokenizeLight(card.text))]));
  const sentences = answer
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

  let counted = 0;
  let supported = 0;
  for (const sentence of sentences) {
    const cited = extractCitationIds(sentence).filter((id) => cardTokens.has(id));
    const content = tokenizeLight(sentence.replace(CITATION_PATTERN, " "));
    if (content.length < 3) continue;
    counted += 1;
    if (cited.length === 0) continue;
    const overlap = content.filter((token) => cited.some((id) => cardTokens.get(id)?.has(token))).length;
    if (overlap >= 2) supported += 1;
  }

  return {
    countedSentences: counted,
    supportedSentences: supported,
    score: counted === 0 ? null : supported / counted,
  };
}

function tokenizeLight(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((token) => token.length > 2);
}

export function citationLabel(card: {
  client_name: string;
  concept: string;
  source_title?: string | null;
}): string {
  const base = `${card.client_name} — ${card.concept}`;
  return card.source_title ? `${base} (${card.source_title})` : base;
}
