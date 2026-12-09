import Link from "next/link";
import { QueryConsole } from "@/components/brain/QueryConsole";
import { BrandMark } from "@/components/shared/BrandMark";
import corpus from "../../../evals/retrieval/corpus.json";

export const dynamic = "force-dynamic";

export default function DemoPage() {
  const clients = new Set(corpus.map((card) => card.client_name)).size;
  return (
    <main className="min-h-screen bg-[var(--cream)] px-4 py-6 text-[var(--ink)] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1100px] space-y-4">
        <div className="flex items-center justify-between gap-4">
          <BrandMark size={34} />
          <Link href="/" className="text-sm text-[var(--ink3)]">
            Home
          </Link>
        </div>
        <div>
          <h1 className="font-display text-4xl font-bold text-[var(--ink)]">Seed corpus</h1>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-[var(--ink3)]">
            This page ranks the {corpus.length} fictional cards checked into the repo and cites card ids. It does not
            call a language model. It abstains when the top hybrid score is at or below the train-fitted gate in{" "}
            <span className="font-mono">evals/retrieval/results.json</span>. A question that gate misses still shows
            the nearest cards, and those cards may not contain the answer.
          </p>
        </div>
        <QueryConsole
          endpoint="/api/demo/query"
          brainName="Seed corpus"
          brainId="seed"
          conceptCount={corpus.length}
          documentCount={clients}
          hasBrain
        />
      </div>
    </main>
  );
}
