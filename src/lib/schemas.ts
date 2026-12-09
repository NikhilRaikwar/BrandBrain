import { z } from "zod";

export const conceptSchema = z.object({
  concept: z.string().trim().min(1).max(240),
  summary: z.string().trim().min(1).max(1200),
  tags: z.array(z.string().trim().min(1).max(48)).min(1).max(6),
});

export const extractedConceptsSchema = z.object({
  concepts: z.array(conceptSchema).min(1).max(7),
});

export const answerObjectSchema = z.object({
  answer: z.string().trim().min(1),
  cited_ids: z.array(z.string().trim().min(1)).max(12).default([]),
  abstain: z.boolean().optional().default(false),
});

export const ogilvyBreakdownItemSchema = z.object({
  principle: z.string().trim().min(1),
  score: z.number(),
  comment: z.string().trim().min(1),
});

export const ogilvyFailureSchema = z.object({
  principle: z.string().trim().min(1),
  what_went_wrong: z.string().trim().min(1),
  how_to_fix: z.string().trim().min(1),
});

export const ogilvyScoreSchema = z.object({
  overall_score: z.number().min(0).max(100),
  breakdown: z.array(ogilvyBreakdownItemSchema).min(1).max(20),
  top_3_failures: z.array(ogilvyFailureSchema).min(1).max(3),
  rewrite: z.string().trim().min(1),
  rewrite_score: z.number().min(0).max(100).optional(),
});

export const queryRequestSchema = z.object({
  question: z.string().trim().min(1).max(2000),
  brainId: z.string().trim().min(1).optional(),
  shareToken: z.string().trim().min(1).optional(),
});

/**
 * Parse a model payload that is either raw JSON or a single fenced block.
 * Does not search the prose for the first array or object.
 */
export function parseModelJson(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const body = (fenced?.[1] ?? trimmed).trim();
  return JSON.parse(body);
}
