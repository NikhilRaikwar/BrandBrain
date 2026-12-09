import { NextResponse } from "next/server";
import { loadConfig } from "@/lib/config";
import { cardText, embedTexts } from "@/lib/embeddings";
import { getChatModel } from "@/lib/llm";
import { logEvent } from "@/lib/log";
import { estimateCostUsd } from "@/lib/pricing";
import { extractedConceptsSchema } from "@/lib/schemas";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { createUserBrain, getCurrentUser, getUserBrainIds } from "@/lib/brain";

export const dynamic = "force-dynamic";

const validSourceTypes = new Set(["campaign", "brand_guide", "brief", "performance_data"]);

const EXTRACT_SYSTEM = `Extract 3 to 7 key concepts from a marketing document.
Return a JSON object with a concepts array. Each concept has:
- concept: short name
- summary: one or two sentences
- tags: 2 to 4 keyword strings
Use only facts from the document.`;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const brainId = body.brainId ? String(body.brainId) : "";
    const sourceType = String(body.sourceType ?? "");
    const clientName = String(body.clientName ?? "").trim();
    const title = String(body.title ?? "").trim();
    const content = String(body.content ?? "").trim();

    if (!sourceType || !clientName || !title || !content) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }
    if (!validSourceTypes.has(sourceType)) {
      return NextResponse.json({ error: "Invalid source type" }, { status: 400 });
    }

    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const validBrainIds = await getUserBrainIds(user.id);
    let resolvedBrainId = validBrainIds.includes(brainId) ? brainId : validBrainIds[0] ?? "";
    let createdBrain = false;

    if (!resolvedBrainId) {
      const brain = await createUserBrain(user.id);
      resolvedBrainId = brain.id;
      createdBrain = true;
    }

    const admin = createSupabaseAdminClient();
    const { data: sourceRow, error: sourceError } = await admin
      .from("raw_sources")
      .insert({
        brain_id: resolvedBrainId,
        title,
        content,
        source_type: sourceType,
        client_name: clientName,
      })
      .select()
      .single();
    if (sourceError || !sourceRow) {
      return NextResponse.json({ error: sourceError?.message ?? "Failed to save source" }, { status: 500 });
    }

    let concepts: Array<{ concept: string; summary: string; tags: string[] }> = [];
    let promptTokens = 0;
    let completionTokens = 0;
    try {
      const config = loadConfig();
      const completion = await getChatModel(config).completeObject(extractedConceptsSchema, {
        system: EXTRACT_SYSTEM,
        user: content,
        maxTokens: 1200,
      });
      concepts = completion.object.concepts;
      promptTokens = completion.usage.promptTokens;
      completionTokens = completion.usage.completionTokens;
    } catch (error) {
      logEvent("error", "ingest.extract_failed", {
        brainId: resolvedBrainId,
        sourceId: sourceRow.id,
        message: error instanceof Error ? error.message : "extraction failed",
      });
      return NextResponse.json(
        {
          error: "The model did not return a valid concept list. The source was saved and no cards were written.",
          brain_id: resolvedBrainId,
          source_saved: true,
          concepts: [],
          count: 0,
        },
        { status: 502 }
      );
    }

    const { data: insertedCards, error: insertCardsError } = await admin
      .from("knowledge_cards")
      .insert(
        concepts.map((concept) => ({
          brain_id: resolvedBrainId,
          source_id: sourceRow.id,
          concept: concept.concept,
          summary: concept.summary,
          client_name: clientName,
          tags: concept.tags,
        }))
      )
      .select("id, concept, summary, client_name, tags");

    if (insertCardsError) {
      logEvent("error", "ingest.cards_failed", { brainId: resolvedBrainId, message: insertCardsError.message });
    } else if (insertedCards && insertedCards.length > 0) {
      try {
        const embeddings = await embedTexts(insertedCards.map((card) => cardText(card)));
        await Promise.all(
          insertedCards.map((card, index) => {
            const embedding = embeddings[index];
            if (!embedding) return Promise.resolve();
            return admin.from("knowledge_cards").update({ embedding }).eq("id", card.id);
          })
        );
      } catch (embedError) {
        logEvent("warn", "ingest.embed_failed", {
          brainId: resolvedBrainId,
          message: embedError instanceof Error ? embedError.message : "embed failed",
        });
      }
    }

    const { data: brainRow } = await admin
      .from("brains")
      .select("docs_ingested, concepts_extracted")
      .eq("id", resolvedBrainId)
      .maybeSingle();

    await admin
      .from("brains")
      .update({
        docs_ingested: (brainRow?.docs_ingested ?? 0) + 1,
        concepts_extracted: (brainRow?.concepts_extracted ?? 0) + concepts.length,
      })
      .eq("id", resolvedBrainId);

    const config = loadConfig();
    const costUsd = estimateCostUsd(promptTokens, completionTokens, {
      inputPerMillion: config.inputCostPerMillion,
      outputPerMillion: config.outputCostPerMillion,
    });

    return NextResponse.json({
      brain_id: resolvedBrainId,
      created_brain: createdBrain,
      concepts,
      count: concepts.length,
      cost_usd: costUsd,
    });
  } catch (error) {
    logEvent("error", "ingest.failed", { message: error instanceof Error ? error.message : "Failed to process document" });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to process document" },
      { status: 500 }
    );
  }
}
