import type { Step, StepId } from "./next-steps.ts";

export type StepState = "todo" | "waiting" | "stuck" | "clears" | "deepens";
export type CaseNotes = Partial<Record<StepId, { state: StepState; note: string }>>;

/**
 * Who owns a company, whether it lobbied and what it gave are all legal and prove nothing. What
 * they turn up is something to date, and never counts toward "still unexplained".
 */
export const JUST_DATES: ReadonlySet<StepId> = new Set(["registry", "lobbying", "donations"]);

const STATES: Record<StepState, string> = { todo: "Not done", waiting: "Asked, waiting", stuck: "Hit a wall", clears: "Points to an ordinary reason", deepens: "Still unexplained" };

/** What a state is called on a step. Finding nothing in a register isn't a reason, and finding something isn't a mark against anyone. */
export function stateLabel(step: StepId, state: StepState): string {
  if (step === "row" && state === "deepens") return "The record says the same";
  if (JUST_DATES.has(step) && state === "clears") return "Nothing found";
  if (JUST_DATES.has(step) && state === "deepens") return "Something to date";
  return STATES[state];
}

/** One sentence on where the question stands. It never says anyone did wrong, whatever the answers. */
export function summarise(steps: Step[], notes: CaseNotes): string {
  const count = (state: StepState, of = steps) => of.filter((s) => notes[s.id]?.state === state).length;
  const dated = steps.filter((s) => JUST_DATES.has(s.id));
  const [dates, nothing] = [count("deepens", dated), count("clears", dated)];
  // That the government's own record says what we say it says is where a question starts, not something unexplained.
  const matches = notes.row?.state === "deepens";
  const [clears, deepens, waiting, stuck] = [count("clears") - nothing, count("deepens") - dates - Number(matches), count("waiting"), count("stuck")];
  const next = steps.find((s) => (notes[s.id]?.state ?? "todo") === "todo");
  if (!matches && clears + deepens + waiting + stuck + dates + nothing === 0) return `Nothing checked yet. Start with: ${steps[0].title.toLowerCase()}.`;
  if (clears > 0 && deepens + waiting + stuck === 0) return `${clears === 1 ? "One answer points" : `${clears} answers point`} to an ordinary reason. If it holds up, this question is answered, and that's worth writing down too.`;
  const parts = [
    matches ? "the government's record says the same" : "",
    clears > 0 ? `${clears} point${clears === 1 ? "s" : ""} to an ordinary reason` : "",
    deepens > 0 ? `${deepens} still unexplained` : "",
    dates > 0 ? `${dates} date${dates === 1 ? "" : "s"} for the timeline` : "",
    nothing > 0 ? `${nothing} search${nothing === 1 ? "" : "es"} found nothing` : "",
    waiting > 0 ? `${waiting} waiting for an answer` : "",
    stuck > 0 ? `${stuck} hit a wall` : "",
  ].filter(Boolean);
  // The file behind the decision is the last thing a person can ask for. Until it has come back without a reason, there is more to try.
  const handOver = notes.request?.state === "deepens" && (notes["hand-over"]?.state ?? "todo") === "todo";
  const then = handOver ? "Time to hand it to someone who can demand answers: an auditor, your MLA or a newsroom that checks first." : next ? `Next: ${next.title.toLowerCase()}.` : "Every step has been tried.";
  return `So far: ${parts.join(", ")}. ${then}`;
}

/** The case file as text. The ordinary reasons travel with it, so a copy can't be read without them. */
export function toMarkdown({ question, rows, ordinary, steps, notes, evidence = [], on }: { question: string; rows: string[]; ordinary: string[]; steps: Step[]; notes: CaseNotes; evidence?: string[]; on: string }): string {
  return [
    `# ${question}`,
    "",
    `Saved ${on}. This is a question about public records. It is not a finding that anyone did wrong.`,
    "",
    "## What the government's list shows",
    ...rows.map((r) => `- ${r}`),
    "",
    "Source: Alberta sole-source contracts, https://www.alberta.ca/sole-source-contracts (Open Government Licence - Alberta)",
    "",
    "## Ordinary reasons this happens",
    ...ordinary.map((o) => `- ${o}`),
    "",
    "## What was checked",
    ...steps.map((s) => {
      const mine = notes[s.id];
      return `- ${s.title}: ${stateLabel(s.id, mine?.state ?? "todo")}${mine?.note ? `. ${mine.note}` : ""}`;
    }),
    "",
    ...(evidence.length > 0 ? ["## Photos and videos", "The files are kept separately. A file's own details can be changed, so they are something to ask about, not proof.", ...evidence, ""] : []),
    `## Where it stands`,
    summarise(steps, notes),
    "",
  ].join("\n");
}
