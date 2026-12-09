import { NextResponse } from "next/server";
import { logEvent } from "@/lib/log";
import { answerSeedQuestion } from "@/lib/seed-query";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const bodySchema = z.object({
  question: z.string().trim().min(1).max(500),
});

export async function POST(request: Request) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Question is required" }, { status: 400 });
  }
  try {
    const result = await answerSeedQuestion(parsed.data.question);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    logEvent("error", "demo.failed", { message: error instanceof Error ? error.message : "demo failed" });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Demo query failed" },
      { status: 500 }
    );
  }
}
