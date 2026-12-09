export const INPUT_COST_PER_M_TOKENS = 0.15;
export const OUTPUT_COST_PER_M_TOKENS = 0.6;
export const USD_TO_INR = 83;

export function estimateCostUsd(
  promptTokens: number,
  completionTokens: number,
  rates?: { inputPerMillion?: number; outputPerMillion?: number }
) {
  const input = rates?.inputPerMillion ?? INPUT_COST_PER_M_TOKENS;
  const output = rates?.outputPerMillion ?? OUTPUT_COST_PER_M_TOKENS;
  return (promptTokens / 1_000_000) * input + (completionTokens / 1_000_000) * output;
}

/** Rough token estimate used only for the public spend cap. Not an invoice. */
export function estimateEmbeddingCostUsd(chars: number, costPerMillion = 0.02) {
  const tokens = Math.ceil(Math.max(chars, 0) / 4);
  return (tokens / 1_000_000) * costPerMillion;
}

export function usdToInr(usd: number) {
  return usd * USD_TO_INR;
}
