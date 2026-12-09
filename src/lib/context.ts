export function buildKnowledgeContext(
  cards: Array<{
    id?: string;
    concept: string;
    summary: string;
    client_name: string;
    tags?: string[] | null;
    title?: string;
  }>
) {
  return cards
    .map((card, index) => {
      const tags = card.tags && card.tags.length > 0 ? ` | Tags: ${card.tags.join(", ")}` : "";
      const label = card.id ? `[c:${card.id}]` : `${index + 1}.`;
      return `${label} [${card.client_name}] ${card.concept}: ${card.summary}${tags}`;
    })
    .join("\n");
}
