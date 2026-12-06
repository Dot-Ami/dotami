"use client";

import { useId, useState } from "react";

import { useJourney } from "@/components/shared/journey-provider";
import { Pill } from "@/components/ui";
import { deleteIdeaLines, type IdeaHoldings } from "@/lib/ventures/delete-idea-lines";
import { venturesWords } from "@/lib/ventures/words";

const words = venturesWords.deleteIdea;

type Step = "closed" | "reading" | "first" | "second" | "working" | "done";

/** What the delete answered, as far as the screen says it. */
interface Outcome {
  name: string;
  wiped: boolean;
}

/**
 * What a request to DotAmi's own server came back with: its JSON answer, or the server's own plain words when it said no.
 * The fetch itself is written out at each call below, with its /api/… path spelled in it, because the privacy scan
 * (tests/privacy-inventory.spec.ts) reads every fetch for a literal path on DotAmi's own server.
 */
async function answerOf(theRequest: () => Promise<Response>): Promise<{ ok: true; body: unknown } | { ok: false; error: string }> {
  try {
    const res = await theRequest();
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    if (res.ok) return { ok: true, body };
    const message = (body as { error?: unknown } | null)?.error;
    return { ok: false, error: typeof message === "string" && message ? message : venturesWords.common.notThrough };
  } catch {
    return { ok: false, error: venturesWords.common.notThrough };
  }
}

/**
 * Delete this idea, by itself (story S2.5.51, pull request 1). A button, then two questions in place: the first says
 * what goes with the idea and what stays (counts read from the data file), the second asks for good; then the idea is
 * deleted (`DELETE /api/ventures/<id>`, which checks the counts shown) and the window forgets the map it still held for
 * it, or a Save of that map would bring the idea back. It says what was done and stays on screen until closed, because
 * the card it sat on may be gone by then. Where this sits on a screen is the maintainer's pick; the words are the
 * same wherever it does (lib/ventures/words.ts `deleteIdea`).
 */
export function DeleteIdea({ ventureId, onDeleted }: { ventureId: string; onDeleted: () => void }) {
  const { forgetIdea } = useJourney();
  const titleId = useId();
  const [step, setStep] = useState<Step>("closed");
  const [name, setName] = useState("");
  const [holdings, setHoldings] = useState<IdeaHoldings>({});
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  async function open() {
    setError(null);
    setStep("reading");
    const read = await answerOf(() => fetch(`/api/ventures/${encodeURIComponent(ventureId)}/holdings`, { cache: "no-store" }));
    if (!read.ok) {
      setError(`${words.failed} ${read.error}`);
      setStep("closed");
      return;
    }
    const body = read.body as { name?: unknown; holdings?: unknown };
    setName(typeof body.name === "string" ? body.name : "");
    setHoldings((typeof body.holdings === "object" && body.holdings !== null ? body.holdings : {}) as IdeaHoldings);
    setStep("first");
  }

  async function remove() {
    setStep("working");
    const result = await answerOf(() =>
      fetch(`/api/ventures/${encodeURIComponent(ventureId)}`, {
        method: "DELETE",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ seen: holdings }),
      }),
    );
    if (!result.ok) {
      // Fresh counts are read the next time it is opened, so a changed file is never deleted on old numbers.
      setError(`${words.failed} ${result.error}`);
      setStep("closed");
      return;
    }
    const body = result.body as { scenarioSeedKey?: unknown; wiped?: unknown };
    if (typeof body.scenarioSeedKey === "string") forgetIdea(body.scenarioSeedKey);
    setOutcome({ name, wiped: body.wiped === true });
    setStep("done");
  }

  if (step === "closed" || step === "reading") {
    return (
      <div>
        {error ? (
          <p role="alert" className="mb-2 text-body text-amber">
            {error}
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => void open()}
          disabled={step === "reading"}
          className="text-small text-stone-dim hover:text-maple disabled:cursor-wait"
        >
          {step === "reading" ? words.reading : words.button}
        </button>
      </div>
    );
  }

  if (step === "done" && outcome) {
    return (
      <section aria-label={words.done.deleted(outcome.name)} className="rounded-lg border border-rule bg-ink p-4">
        <p className="text-body text-paper">{words.done.deleted(outcome.name)}</p>
        <p className={`mt-1 text-body ${outcome.wiped ? "text-paper-dim" : "text-amber"}`}>{outcome.wiped ? words.done.wiped : words.done.notWiped}</p>
        <div className="mt-3">
          <Pill variant="ghost" size="small" onClick={onDeleted}>
            {words.done.close}
          </Pill>
        </div>
      </section>
    );
  }

  const { goes, stays } = deleteIdeaLines(holdings);

  return (
    <section aria-labelledby={titleId} className="rounded-lg border border-rule bg-ink p-4">
      {step === "first" ? (
        <>
          <h3 id={titleId} className="font-serif text-title font-bold text-paper">
            {words.first.title(name)}
          </h3>
          <p className="mt-2 text-body text-paper-dim">{words.first.goesIntro}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-body text-paper">
            {goes.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {stays.length > 0 ? (
            <>
              <p className="mt-3 text-body text-paper-dim">{words.first.staysIntro}</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-body text-paper">
                {stays.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </>
          ) : null}
          <p className="mt-3 text-small text-stone">{words.first.copiesNote}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Pill variant="ghost" size="small" onClick={() => setStep("closed")}>
              {words.first.keep}
            </Pill>
            <Pill variant="maple-out" size="small" onClick={() => setStep("second")}>
              {words.first.next}
            </Pill>
          </div>
        </>
      ) : (
        <>
          <h3 id={titleId} className="font-serif text-title font-bold text-paper">
            {words.second.title(name)}
          </h3>
          <p className="mt-2 text-body text-paper-dim">{words.second.body}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Pill variant="ghost" size="small" onClick={() => setStep("closed")} disabled={step === "working"}>
              {words.second.keep}
            </Pill>
            <Pill variant="maple" size="small" onClick={() => void remove()} disabled={step === "working"}>
              {step === "working" ? words.second.working : words.second.go}
            </Pill>
          </div>
        </>
      )}
    </section>
  );
}
