import { logEvent } from "../log";
import { isRetriableError } from "./errors";

export async function withRetry<T>(
  label: string,
  retries: number,
  fn: () => Promise<T>
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isRetriableError(error) || attempt === retries) throw error;
      const delayMs = Math.min(4_000, 250 * 2 ** attempt);
      logEvent("warn", "llm.retry", {
        label,
        attempt,
        delayMs,
        message: error instanceof Error ? error.message : "request failed",
        status: error instanceof Error && "status" in error ? (error as { status?: number }).status : undefined,
      });
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}
