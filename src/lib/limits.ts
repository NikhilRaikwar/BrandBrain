import { createHash } from "crypto";

export type LimitReason = "rate_token" | "rate_ip" | "spend_cap";

export type LimitDecision =
  | { allowed: true }
  | { allowed: false; reason: LimitReason; retryAfterSeconds: number };

export function evaluatePublicQueryLimit(input: {
  tokenQueriesLastHour: number;
  ipQueriesLastHour: number;
  spendTodayUsd: number;
  perTokenPerHour: number;
  perIpPerHour: number;
  dailySpendCapUsd: number;
  now?: Date;
}): LimitDecision {
  if (input.tokenQueriesLastHour >= input.perTokenPerHour) {
    return { allowed: false, reason: "rate_token", retryAfterSeconds: 3600 };
  }
  if (input.ipQueriesLastHour >= input.perIpPerHour) {
    return { allowed: false, reason: "rate_ip", retryAfterSeconds: 3600 };
  }
  if (input.spendTodayUsd >= input.dailySpendCapUsd) {
    return {
      allowed: false,
      reason: "spend_cap",
      retryAfterSeconds: secondsUntilUtcMidnight(input.now ?? new Date()),
    };
  }
  return { allowed: true };
}

export function secondsUntilUtcMidnight(now: Date): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(1, Math.ceil((next - now.getTime()) / 1000));
}

export function hashRequester(ip: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}

export function clientIpFromHeaders(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || "unknown";
}

export function publicLimitMessage(reason: LimitReason): string {
  if (reason === "rate_token") return "This shared brain has hit its hourly question limit.";
  if (reason === "rate_ip") return "Too many questions from this network. Try again later.";
  return "This shared brain has hit its daily spend cap.";
}
