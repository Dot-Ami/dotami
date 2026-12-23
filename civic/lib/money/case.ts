import type { Step, StepId } from "./next-steps.ts";

export type StepState = "todo" | "waiting" | "stuck" | "clears" | "deepens";
export type CaseNotes = Partial<Record<StepId, { state: StepState; note: string }>>;

/** One sentence on where the question stands. It never says anyone did wrong, whatever the answers. */
export function summarise(steps: Step[], notes: CaseNotes): string {
  const count = (state: StepState) => steps.filter((s) => notes[s.id]?.state === state).length;
  const [clears, deepens, waiting, stuck] = [count("clears"), count("deepens"), count("waiting"), count("stuck")];
  const next = steps.find((s) => (notes[s.id]?.state ?? "todo") === "todo");
  if (clears + deepens + waiting + stuck === 0) return `Nothing checked yet. Start with: ${steps[0].title.toLowerCase()}.`;
  if (clears > 0 && deepens === 0) return `${clears === 1 ? "One answer points" : `${clears} answers point`} to an ordinary reason. If it holds up, this question is answered, and that's worth writing down too.`;
  const parts = [
    clears > 0 ? `${clears} point${clears === 1 ? "s" : ""} to an ordinary reason` : "",
    deepens > 0 ? `${deepens} still unexplained` : "",
    waiting > 0 ? `${waiting} waiting for an answer` : "",
    stuck > 0 ? `${stuck} hit a wall` : "",
  ].filter(Boolean);
  const then = deepens >= 3 || !next ? "Time to hand it to someone who can demand answers: an auditor, your MLA or a newsroom that checks first." : `Next: ${next.title.toLowerCase()}.`;
  return `So far: ${parts.join(", ")}. ${then}`;
}

const SAYS: Record<StepState, string> = { todo: "Not done", waiting: "Asked, waiting", stuck: "Hit a wall", clears: "Points to an ordinary reason", deepens: "Still unexplained" };

/** The case file as text. The ordinary reasons travel with it, so a copy can't be read without them. */
export function toMarkdown({ question, rows, ordinary, steps, notes, on }: { question: string; rows: string[]; ordinary: string[]; steps: Step[]; notes: CaseNotes; on: string }): string {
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
      return `- ${s.title}: ${SAYS[mine?.state ?? "todo"]}${mine?.note ? `. ${mine.note}` : ""}`;
    }),
    "",
    `## Where it stands`,
    summarise(steps, notes),
    "",
  ].join("\n");
}
