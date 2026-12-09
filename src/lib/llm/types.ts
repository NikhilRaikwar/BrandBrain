import type { z } from "zod";

export type TokenUsage = {
  promptTokens: number;
  completionTokens: number;
};

export type ChatRequest = {
  system: string;
  user: string;
  maxTokens?: number;
  jsonObject?: boolean;
};

export interface ChatModel {
  readonly id: string;
  readonly provider: string;
  completeText(request: ChatRequest): Promise<{ content: string; usage: TokenUsage }>;
  completeObject<T>(schema: z.ZodType<T>, request: ChatRequest): Promise<{ object: T; usage: TokenUsage }>;
}

export interface EmbeddingModel {
  readonly id: string;
  readonly provider: string;
  readonly dimensions: number;
  embed(texts: string[]): Promise<number[][]>;
}
