import type { z } from "zod";
import { logEvent } from "../log";
import { parseModelJson } from "../schemas";
import { SchemaError } from "./errors";
import type { ChatModel, ChatRequest, TokenUsage } from "./types";

export async function completeObject<T>(
  model: ChatModel,
  schema: z.ZodType<T>,
  request: ChatRequest
): Promise<{ object: T; usage: TokenUsage }> {
  const system = `${request.system}\n\nRespond with one JSON object and no markdown fence.`;
  let lastError = "The response was not valid JSON for the schema.";
  let usage: TokenUsage = { promptTokens: 0, completionTokens: 0 };

  for (let attempt = 0; attempt < 2; attempt++) {
    const user =
      attempt === 0
        ? request.user
        : `${request.user}\n\nThe previous reply failed validation: ${lastError}\nReturn only a JSON object that satisfies the schema.`;
    const completion = await model.completeText({
      system,
      user,
      maxTokens: request.maxTokens,
      jsonObject: true,
    });
    usage = {
      promptTokens: usage.promptTokens + completion.usage.promptTokens,
      completionTokens: usage.completionTokens + completion.usage.completionTokens,
    };
    try {
      const object = schema.parse(parseModelJson(completion.content));
      return { object, usage };
    } catch (error) {
      lastError = error instanceof Error ? error.message.slice(0, 400) : "invalid";
      logEvent("warn", "llm.schema_reject", { provider: model.provider, model: model.id, attempt, message: lastError });
    }
  }

  throw new SchemaError(lastError);
}
