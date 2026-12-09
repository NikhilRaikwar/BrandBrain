import type { AppConfig } from "../config";
import { ProviderError } from "./errors";
import { withRetry } from "./retry";
import { completeObject } from "./structured";
import type { ChatModel, ChatRequest } from "./types";

type AnthropicResponse = {
  content?: Array<{ type?: string; text?: string }>;
  usage?: { input_tokens?: number; output_tokens?: number };
  error?: { message?: string };
};

export function createAnthropicChat(config: AppConfig, apiKey: string): ChatModel {
  const model: ChatModel = {
    id: config.chatModel,
    provider: "anthropic",
    async completeText(request: ChatRequest) {
      return withRetry("chat:anthropic", config.LLM_MAX_RETRIES, async () => {
        const response = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          signal: AbortSignal.timeout(config.LLM_TIMEOUT_MS),
          headers: {
            "content-type": "application/json",
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
            model: config.chatModel,
            max_tokens: request.maxTokens ?? 800,
            system: request.system,
            messages: [{ role: "user", content: request.user }],
          }),
        });
        const body = (await response.json().catch(() => ({}))) as AnthropicResponse;
        if (!response.ok) {
          throw new ProviderError(body.error?.message || `Anthropic request failed (${response.status})`, response.status);
        }
        const content = (body.content ?? [])
          .filter((block) => block.type === "text" && block.text)
          .map((block) => block.text)
          .join("\n");
        return {
          content,
          usage: {
            promptTokens: body.usage?.input_tokens ?? 0,
            completionTokens: body.usage?.output_tokens ?? 0,
          },
        };
      });
    },
    completeObject(schema, request) {
      return completeObject(model, schema, request);
    },
  };
  return model;
}
