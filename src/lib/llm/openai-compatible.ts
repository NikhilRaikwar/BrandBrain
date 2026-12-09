import OpenAI from "openai";
import type { AppConfig } from "../config";
import { EMBEDDING_DIMENSIONS } from "../fusion-weights";
import { ProviderError } from "./errors";
import { withRetry } from "./retry";
import { completeObject } from "./structured";
import type { ChatModel, ChatRequest, EmbeddingModel, TokenUsage } from "./types";

function usageOf(usage: { prompt_tokens?: number; completion_tokens?: number } | undefined): TokenUsage {
  return {
    promptTokens: usage?.prompt_tokens ?? 0,
    completionTokens: usage?.completion_tokens ?? 0,
  };
}

function asProviderError(error: unknown): ProviderError {
  if (error instanceof ProviderError) return error;
  const status = typeof error === "object" && error && "status" in error ? Number((error as { status?: number }).status) : undefined;
  const message = error instanceof Error ? error.message : "Model request failed";
  return new ProviderError(message, Number.isFinite(status) ? status : undefined);
}

export function createOpenAICompatibleChat(config: AppConfig, apiKey: string, baseURL?: string): ChatModel {
  const client = new OpenAI({
    apiKey,
    baseURL,
    timeout: config.LLM_TIMEOUT_MS,
    maxRetries: 0,
    defaultHeaders: baseURL
      ? {
          "HTTP-Referer": config.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
          "X-OpenRouter-Title": "BrandBrain",
        }
      : undefined,
  });

  const model: ChatModel = {
    id: config.chatModel,
    provider: config.LLM_PROVIDER,
    async completeText(request: ChatRequest) {
      return withRetry(`chat:${config.LLM_PROVIDER}`, config.LLM_MAX_RETRIES, async () => {
        try {
          const completion = await client.chat.completions.create({
            model: config.chatModel,
            messages: [
              { role: "system", content: request.system },
              { role: "user", content: request.user },
            ],
            max_tokens: request.maxTokens,
            response_format: request.jsonObject ? { type: "json_object" } : undefined,
          });
          return {
            content: completion.choices[0]?.message?.content ?? "",
            usage: usageOf(completion.usage),
          };
        } catch (error) {
          const wrapped = asProviderError(error);
          if (request.jsonObject && wrapped.status === 400) {
            const completion = await client.chat.completions.create({
              model: config.chatModel,
              messages: [
                { role: "system", content: request.system },
                { role: "user", content: request.user },
              ],
              max_tokens: request.maxTokens,
            });
            return {
              content: completion.choices[0]?.message?.content ?? "",
              usage: usageOf(completion.usage),
            };
          }
          throw wrapped;
        }
      });
    },
    completeObject(schema, request) {
      return completeObject(model, schema, request);
    },
  };

  return model;
}

export function createOpenAICompatibleEmbeddings(
  config: AppConfig,
  apiKey: string,
  baseURL?: string
): EmbeddingModel {
  const client = new OpenAI({
    apiKey,
    baseURL,
    timeout: config.EMBED_TIMEOUT_MS,
    maxRetries: 0,
    defaultHeaders: baseURL
      ? {
          "HTTP-Referer": config.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
          "X-OpenRouter-Title": "BrandBrain",
        }
      : undefined,
  });

  return {
    id: config.embeddingModel,
    provider: config.EMBEDDING_PROVIDER,
    dimensions: EMBEDDING_DIMENSIONS,
    async embed(texts: string[]) {
      return withRetry(`embed:${config.EMBEDDING_PROVIDER}`, config.LLM_MAX_RETRIES, async () => {
        try {
          const response = await client.embeddings.create({
            model: config.embeddingModel,
            input: texts,
          });
          const vectors = [...response.data].sort((a, b) => a.index - b.index).map((item) => item.embedding);
          for (const vector of vectors) {
            if (vector.length !== EMBEDDING_DIMENSIONS) {
              throw new ProviderError(
                `Embedding model returned ${vector.length} dimensions; knowledge_cards.embedding is vector(${EMBEDDING_DIMENSIONS}).`
              );
            }
          }
          return vectors;
        } catch (error) {
          throw asProviderError(error);
        }
      });
    },
  };
}
