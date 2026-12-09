import { NextResponse } from "next/server";
import { answerQuestion, ABSTAIN_ANSWER } from "@/lib/answer";
import { citationLabel } from "@/lib/citations";
import { loadConfig } from "@/lib/config";
import { clientIpFromHeaders, evaluatePublicQueryLimit, hashRequester, publicLimitMessage } from "@/lib/limits";
import { logEvent } from "@/lib/log";
import { estimateCostUsd, estimateEmbeddingCostUsd } from "@/lib/pricing";
import { createSupabaseRetrievalBackend, retrieveCards } from "@/lib/retrieval";
import { queryRequestSchema } from "@/lib/schemas";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { getBrainByToken, getCurrentUser, getUserBrainIds } from "@/lib/brain";
import { OPENAI_MIN_COSINE, PRODUCTION_RETRIEVAL_MODE } from "@/lib/fusion-weights";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const started = Date.now();
  try {
    const config = loadConfig();
    const parsed = queryRequestSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json({ error: "Question is required" }, { status: 400 });
    }

    const { question } = parsed.data;
    const admin = createSupabaseAdminClient();
    let resolvedBrainId = parsed.data.brainId ?? null;
    let isPublicRequest = false;
    let requesterHash: string | null = null;

    if (parsed.data.shareToken) {
      const brain = await getBrainByToken(parsed.data.shareToken);
      if (!brain) {
        return NextResponse.json({ error: "Brain not found or not public" }, { status: 404 });
      }
      resolvedBrainId = brain.id;
      isPublicRequest = true;
      requesterHash = hashRequester(clientIpFromHeaders(request.headers), config.RATE_LIMIT_IP_SALT);
      const gate = await enforcePublicLimits(admin, brain.id, requesterHash, config);
      if (gate) return gate;
    } else {
      const user = await getCurrentUser();
      if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      const validBrainIds = await getUserBrainIds(user.id);
      if (!resolvedBrainId || !validBrainIds.includes(resolvedBrainId)) {
        resolvedBrainId = validBrainIds[0] ?? null;
      }
      if (!resolvedBrainId) {
        return NextResponse.json({ error: "Brain not found" }, { status: 404 });
      }
    }

    if (!resolvedBrainId) {
      return NextResponse.json({ error: "Brain not found" }, { status: 404 });
    }
    const brainId = resolvedBrainId;

    const retrieval = await retrieveCards(createSupabaseRetrievalBackend(admin), brainId, question, {
      mode: PRODUCTION_RETRIEVAL_MODE,
      minSimilarity: OPENAI_MIN_COSINE,
    });

    const embedCost = retrieval.embedAttempted
      ? estimateEmbeddingCostUsd(question.length, config.embedCostPerMillion)
      : 0;

    if (retrieval.cards.length === 0 || retrieval.retrievalMode === "abstain") {
      await writeQueryLog(admin, {
        brainId,
        question,
        answer: ABSTAIN_ANSWER,
        sources: [],
        citedIds: [],
        costUsd: embedCost,
        tokens: 0,
        mode: "abstain",
        latencyMs: Date.now() - started,
        isPublicRequest,
        requesterHash,
      });
      return NextResponse.json(
        {
          answer: ABSTAIN_ANSWER,
          sources: [],
          citations: [],
          abstained: true,
          retrieval_mode: retrieval.retrievalMode,
          answer_mode: "extractive",
          cost_usd: embedCost,
          public: isPublicRequest,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const generated = await answerQuestion(question, retrieval.cards);
    const chatCost = estimateCostUsd(generated.usage.promptTokens, generated.usage.completionTokens, {
      inputPerMillion: config.inputCostPerMillion,
      outputPerMillion: config.outputCostPerMillion,
    });
    const costUsd = embedCost + chatCost;
    const cited = retrieval.cards.filter((card) => generated.citedIds.includes(card.id));
    const titles = await sourceTitles(admin, cited.map((card) => card.source_id).filter((id): id is string => Boolean(id)));
    const citations = cited.map((card) => ({
      id: card.id,
      concept: card.concept,
      client_name: card.client_name,
      source_title: titles.get(card.source_id ?? "") ?? card.source_title ?? null,
      label: citationLabel({
        client_name: card.client_name,
        concept: card.concept,
        source_title: titles.get(card.source_id ?? "") ?? card.source_title,
      }),
    }));

    await writeQueryLog(admin, {
      brainId,
      question,
      answer: generated.answer,
      sources: citations.map((citation) => citation.label),
      citedIds: generated.citedIds,
      costUsd,
      tokens: generated.usage.promptTokens + generated.usage.completionTokens,
      mode: retrieval.retrievalMode,
      latencyMs: Date.now() - started,
      isPublicRequest,
      requesterHash,
    });

    if (!generated.abstain) {
      const { data: brainRow } = await admin
        .from("brains")
        .select("queries_answered")
        .eq("id", brainId)
        .maybeSingle();
      await admin
        .from("brains")
        .update({ queries_answered: (brainRow?.queries_answered ?? 0) + 1 })
        .eq("id", brainId);
    }

    logEvent("info", "query.complete", {
      brainId,
      public: isPublicRequest,
      retrievalMode: retrieval.retrievalMode,
      answerMode: generated.answerMode,
      citations: generated.citedIds.length,
      rejected: generated.rejectedIds.length,
      costUsd,
      costRate: config.costRateSource,
      latencyMs: Date.now() - started,
    });

    return NextResponse.json(
      {
        answer: generated.answer,
        sources: citations.map((citation) => citation.label),
        citations,
        abstained: generated.abstain,
        retrieval_mode: retrieval.retrievalMode,
        answer_mode: generated.answerMode,
        degraded: retrieval.degraded,
        cost_usd: costUsd,
        public: isPublicRequest,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    logEvent("error", "query.failed", { message: error instanceof Error ? error.message : "Query failed" });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Query failed" },
      { status: 500 }
    );
  }
}

async function enforcePublicLimits(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  brainId: string,
  requesterHash: string,
  config: ReturnType<typeof loadConfig>
) {
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);

  const [tokenResult, ipResult, spendResult] = await Promise.all([
    admin
      .from("query_log")
      .select("id", { count: "exact", head: true })
      .eq("brain_id", brainId)
      .eq("is_public_request", true)
      .gte("created_at", hourAgo),
    admin
      .from("query_log")
      .select("id", { count: "exact", head: true })
      .eq("brain_id", brainId)
      .eq("is_public_request", true)
      .eq("requester_hash", requesterHash)
      .gte("created_at", hourAgo),
    admin
      .from("query_log")
      .select("cost_usd")
      .eq("brain_id", brainId)
      .eq("is_public_request", true)
      .gte("created_at", dayStart.toISOString()),
  ]);

  if (tokenResult.error || ipResult.error || spendResult.error) {
    logEvent("error", "query.limit_check_failed", {
      brainId,
      message: tokenResult.error?.message || ipResult.error?.message || spendResult.error?.message,
    });
    return NextResponse.json(
      { error: "Public query guards are unavailable. Apply migration 006 before sharing this brain." },
      { status: 503 }
    );
  }

  const spendTodayUsd = (spendResult.data ?? []).reduce((sum, row) => sum + Number(row.cost_usd ?? 0), 0);
  const decision = evaluatePublicQueryLimit({
    tokenQueriesLastHour: tokenResult.count ?? 0,
    ipQueriesLastHour: ipResult.count ?? 0,
    spendTodayUsd,
    perTokenPerHour: config.PUBLIC_RATE_LIMIT_PER_TOKEN_PER_HOUR,
    perIpPerHour: config.PUBLIC_RATE_LIMIT_PER_IP_PER_HOUR,
    dailySpendCapUsd: config.PUBLIC_DAILY_SPEND_CAP_USD,
  });

  if (!decision.allowed) {
    logEvent("warn", "query.limited", { brainId, reason: decision.reason });
    return NextResponse.json(
      { error: publicLimitMessage(decision.reason), reason: decision.reason },
      { status: 429, headers: { "Retry-After": String(decision.retryAfterSeconds), "Cache-Control": "no-store" } }
    );
  }
  return null;
}

async function sourceTitles(admin: ReturnType<typeof createSupabaseAdminClient>, sourceIds: string[]) {
  const titles = new Map<string, string>();
  if (sourceIds.length === 0) return titles;
  const { data } = await admin.from("raw_sources").select("id, title").in("id", sourceIds);
  for (const row of data ?? []) titles.set(row.id, row.title);
  return titles;
}

async function writeQueryLog(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  row: {
    brainId: string;
    question: string;
    answer: string;
    sources: string[];
    citedIds: string[];
    costUsd: number;
    tokens: number;
    mode: string;
    latencyMs: number;
    isPublicRequest: boolean;
    requesterHash: string | null;
  }
) {
  const { error } = await admin.from("query_log").insert({
    brain_id: row.brainId,
    question: row.question,
    answer: row.answer,
    sources_used: row.sources,
    tokens_used: row.tokens,
    cost_usd: row.costUsd,
    retrieval_mode: row.mode,
    latency_ms: row.latencyMs,
    cited_card_ids: row.citedIds,
    is_public_request: row.isPublicRequest,
    requester_hash: row.requesterHash,
  });
  if (error) {
    logEvent("error", "query.log_failed", { brainId: row.brainId, message: error.message });
  }
}
