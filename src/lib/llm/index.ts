import { loadConfig, type AppConfig } from "../config";
import { createAnthropicChat } from "./anthropic";
import { ConfigError } from "./errors";
import { createOpenAICompatibleChat, createOpenAICompatibleEmbeddings } from "./openai-compatible";
import type { ChatModel, EmbeddingModel } from "./types";

export function getChatModel(config: AppConfig = loadConfig()): ChatModel {
  if (config.LLM_PROVIDER === "anthropic") {
    if (!config.ANTHROPIC_API_KEY) throw new ConfigError("ANTHROPIC_API_KEY is required when LLM_PROVIDER=anthropic.");
    return createAnthropicChat(config, config.ANTHROPIC_API_KEY);
  }
  if (config.LLM_PROVIDER === "openai") {
    if (!config.OPENAI_API_KEY) throw new ConfigError("OPENAI_API_KEY is required when LLM_PROVIDER=openai.");
    return createOpenAICompatibleChat(config, config.OPENAI_API_KEY);
  }
  if (!config.OPENROUTER_API_KEY) throw new ConfigError("OPENROUTER_API_KEY is required when LLM_PROVIDER=openrouter.");
  return createOpenAICompatibleChat(config, config.OPENROUTER_API_KEY, "https://openrouter.ai/api/v1");
}

export function getEmbeddingModel(config: AppConfig = loadConfig()): EmbeddingModel {
  if (config.EMBEDDING_PROVIDER === "openai") {
    if (!config.OPENAI_API_KEY) throw new ConfigError("OPENAI_API_KEY is required when EMBEDDING_PROVIDER=openai.");
    return createOpenAICompatibleEmbeddings(config, config.OPENAI_API_KEY);
  }
  if (!config.OPENROUTER_API_KEY) {
    throw new ConfigError("OPENROUTER_API_KEY is required when EMBEDDING_PROVIDER=openrouter.");
  }
  return createOpenAICompatibleEmbeddings(config, config.OPENROUTER_API_KEY, "https://openrouter.ai/api/v1");
}

export type { ChatModel, EmbeddingModel, TokenUsage } from "./types";
