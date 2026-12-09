import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/lib/config";
import { logEvent } from "../src/lib/log";
import { INPUT_COST_PER_M_TOKENS, OUTPUT_COST_PER_M_TOKENS, estimateCostUsd } from "../src/lib/pricing";

describe("config", () => {
  it("defaults to OpenRouter and the gpt-4o-mini rate card", () => {
    const config = loadConfig({} as NodeJS.ProcessEnv);
    expect(config.LLM_PROVIDER).toBe("openrouter");
    expect(config.chatModel).toBe("openai/gpt-4o-mini");
    expect(config.costRateSource).toBe("default_gpt4o_mini");
    expect(config.inputCostPerMillion).toBe(INPUT_COST_PER_M_TOKENS);
    expect(config.outputCostPerMillion).toBe(OUTPUT_COST_PER_M_TOKENS);
    expect(config.PUBLIC_DAILY_SPEND_CAP_USD).toBe(0.25);
  });

  it("swaps the chat model when the provider changes", () => {
    const config = loadConfig({ LLM_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "test" } as unknown as NodeJS.ProcessEnv);
    expect(config.chatModel).toBe("claude-sonnet-4-5");
  });

  it("uses an operator-supplied rate instead of inventing one", () => {
    const config = loadConfig({
      LLM_INPUT_COST_PER_M_TOKENS: "3",
      LLM_OUTPUT_COST_PER_M_TOKENS: "15",
    } as unknown as NodeJS.ProcessEnv);
    expect(config.costRateSource).toBe("env");
    expect(estimateCostUsd(1_000_000, 0, { inputPerMillion: config.inputCostPerMillion })).toBe(3);
  });
});

describe("log", () => {
  it("drops secret-looking fields", () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (line: string) => lines.push(line);
    logEvent("info", "test.event", { apiKey: "sk-secret", brainId: "seed", questionChars: 12 });
    console.log = original;
    expect(lines[0]).toContain("seed");
    expect(lines[0]).not.toContain("sk-secret");
  });
});
