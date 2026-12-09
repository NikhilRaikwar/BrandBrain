import { z } from "zod";

const emptyToUndefined = (value: unknown) => (value === "" || value === undefined ? undefined : value);

const optionalNumber = (fallback: number) =>
  z.preprocess(emptyToUndefined, z.coerce.number().finite().default(fallback));

export const envSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional().default(""),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional().default(""),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(""),
  OPENROUTER_API_KEY: z.string().optional().default(""),
  OPENAI_API_KEY: z.string().optional().default(""),
  ANTHROPIC_API_KEY: z.string().optional().default(""),
  LLM_PROVIDER: z.enum(["openrouter", "openai", "anthropic"]).default("openrouter"),
  EMBEDDING_PROVIDER: z.enum(["openrouter", "openai"]).default("openrouter"),
  LLM_MODEL: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  EMBEDDING_MODEL: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  OPENROUTER_EMBED_MODEL: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
  LLM_TIMEOUT_MS: optionalNumber(25_000),
  EMBED_TIMEOUT_MS: optionalNumber(20_000),
  LLM_MAX_RETRIES: z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).max(5).default(2)),
  PUBLIC_RATE_LIMIT_PER_TOKEN_PER_HOUR: optionalNumber(30),
  PUBLIC_RATE_LIMIT_PER_IP_PER_HOUR: optionalNumber(10),
  PUBLIC_DAILY_SPEND_CAP_USD: optionalNumber(0.25),
  RATE_LIMIT_IP_SALT: z.string().min(1).default("brandbrain-public-v1"),
  BRANDBRAIN_DEMO: z.enum(["0", "1"]).optional(),
  NEXT_PUBLIC_SITE_URL: z.string().optional().default("http://localhost:3000"),
  LLM_INPUT_COST_PER_M_TOKENS: z.preprocess(emptyToUndefined, z.coerce.number().positive().optional()),
  LLM_OUTPUT_COST_PER_M_TOKENS: z.preprocess(emptyToUndefined, z.coerce.number().positive().optional()),
  EMBED_COST_PER_M_TOKENS: z.preprocess(emptyToUndefined, z.coerce.number().nonnegative().optional()),
});

export type AppConfig = z.infer<typeof envSchema> & {
  chatModel: string;
  embeddingModel: string;
  costRateSource: "env" | "default_gpt4o_mini";
  inputCostPerMillion: number;
  outputCostPerMillion: number;
  embedCostPerMillion: number;
};

export function defaultChatModel(provider: AppConfig["LLM_PROVIDER"]): string {
  if (provider === "anthropic") return "claude-sonnet-4-5";
  if (provider === "openai") return "gpt-4o-mini";
  return "openai/gpt-4o-mini";
}

export function defaultEmbeddingModel(provider: AppConfig["EMBEDDING_PROVIDER"], openrouterModel?: string): string {
  if (provider === "openai") return "text-embedding-3-small";
  return openrouterModel || "openai/text-embedding-3-small";
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.parse(env);
  const chatModel = parsed.LLM_MODEL || defaultChatModel(parsed.LLM_PROVIDER);
  const embeddingModel =
    parsed.EMBEDDING_MODEL ||
    defaultEmbeddingModel(parsed.EMBEDDING_PROVIDER, parsed.OPENROUTER_EMBED_MODEL);
  const hasCustomChatRate =
    parsed.LLM_INPUT_COST_PER_M_TOKENS !== undefined && parsed.LLM_OUTPUT_COST_PER_M_TOKENS !== undefined;

  return {
    ...parsed,
    chatModel,
    embeddingModel,
    costRateSource: hasCustomChatRate ? "env" : "default_gpt4o_mini",
    inputCostPerMillion: parsed.LLM_INPUT_COST_PER_M_TOKENS ?? 0.15,
    outputCostPerMillion: parsed.LLM_OUTPUT_COST_PER_M_TOKENS ?? 0.6,
    embedCostPerMillion: parsed.EMBED_COST_PER_M_TOKENS ?? 0.02,
  };
}

export function assertSupabaseConfig(config: AppConfig): void {
  if (!config.NEXT_PUBLIC_SUPABASE_URL || !config.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Supabase URL and service role key are required for this command.");
  }
}
