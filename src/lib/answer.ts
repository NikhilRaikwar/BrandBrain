import { buildKnowledgeContext } from "./context";
import { extractCitationIds, stripInvalidCitations, validateCitations } from "./citations";
import { getChatModel, type TokenUsage } from "./llm";
import { logEvent } from "./log";
import type { RetrievedCard } from "./retrieval";
import { answerObjectSchema } from "./schemas";

export const ABSTAIN_ANSWER = "I don't have evidence for this in the ingested documents.";

const ZERO_USAGE: TokenUsage = { promptTokens: 0, completionTokens: 0 };

const ANSWER_SYSTEM = `You are BrandBrain, answering from one agency's knowledge cards.
Use only those cards. Every factual sentence must cite the card id in the form [c:CARD_ID].
The cited_ids array must list the same ids. Never invent an id.
If the cards do not contain the answer, set abstain to true, cited_ids to an empty array, and answer with a short refusal.`;

export type AnswerResult = {
  answer: string;
  citedIds: string[];
  rejectedIds: string[];
  abstain: boolean;
  answerMode: "generated" | "extractive";
  usage: TokenUsage;
};

export function extractiveAnswer(cards: RetrievedCard[]): AnswerResult {
  const top = cards.slice(0, 3);
  if (top.length === 0) {
    return {
      answer: ABSTAIN_ANSWER,
      citedIds: [],
      rejectedIds: [],
      abstain: true,
      answerMode: "extractive",
      usage: ZERO_USAGE,
    };
  }
  const body = top.map((card) => `[c:${card.id}] ${card.concept}: ${card.summary}`).join("\n\n");
  return {
    answer: `No model was called. These are the nearest cards, and they may not contain the answer:\n\n${body}`,
    citedIds: top.map((card) => card.id),
    rejectedIds: [],
    abstain: false,
    answerMode: "extractive",
    usage: ZERO_USAGE,
  };
}

export async function answerQuestion(question: string, cards: RetrievedCard[]): Promise<AnswerResult> {
  if (cards.length === 0) return extractiveAnswer(cards);

  try {
    const model = getChatModel();
    const completion = await model.completeObject(answerObjectSchema, {
      system: ANSWER_SYSTEM,
      user: `Knowledge cards:\n${buildKnowledgeContext(cards)}\n\nQuestion: ${question}`,
      maxTokens: 700,
    });

    if (completion.object.abstain) {
      return {
        answer: ABSTAIN_ANSWER,
        citedIds: [],
        rejectedIds: [],
        abstain: true,
        answerMode: "generated",
        usage: completion.usage,
      };
    }

    const retrievedIds = cards.map((card) => card.id);
    const claimed = [...(completion.object.cited_ids ?? []), ...extractCitationIds(completion.object.answer)];
    const { valid, rejected } = validateCitations(claimed, retrievedIds);
    return {
      answer: stripInvalidCitations(completion.object.answer, new Set(valid)),
      citedIds: valid,
      rejectedIds: rejected,
      abstain: false,
      answerMode: "generated",
      usage: completion.usage,
    };
  } catch (error) {
    logEvent("warn", "answer.degraded", {
      message: error instanceof Error ? error.message : "generation failed",
    });
    return extractiveAnswer(cards);
  }
}
