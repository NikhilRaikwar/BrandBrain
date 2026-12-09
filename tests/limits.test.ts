import { describe, expect, it } from "vitest";
import { evaluatePublicQueryLimit, hashRequester } from "../src/lib/limits";

const base = {
  tokenQueriesLastHour: 0,
  ipQueriesLastHour: 0,
  spendTodayUsd: 0,
  perTokenPerHour: 30,
  perIpPerHour: 10,
  dailySpendCapUsd: 0.25,
};

describe("public query limits", () => {
  it("allows a request under every cap", () => {
    expect(evaluatePublicQueryLimit(base).allowed).toBe(true);
  });

  it("blocks the share token hourly cap", () => {
    const decision = evaluatePublicQueryLimit({ ...base, tokenQueriesLastHour: 30 });
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) expect(decision.reason).toBe("rate_token");
  });

  it("blocks the per-network cap", () => {
    const decision = evaluatePublicQueryLimit({ ...base, ipQueriesLastHour: 10 });
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) expect(decision.reason).toBe("rate_ip");
  });

  it("blocks the daily spend cap", () => {
    const decision = evaluatePublicQueryLimit({ ...base, spendTodayUsd: 0.25 });
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) expect(decision.reason).toBe("spend_cap");
  });

  it("hashes the address instead of keeping it", () => {
    const hash = hashRequester("203.0.113.8", "salt");
    expect(hash).toHaveLength(32);
    expect(hash).not.toContain("203.0.113.8");
    expect(hashRequester("203.0.113.8", "salt")).toBe(hash);
  });
});
