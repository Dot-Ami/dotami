import { venturesWords } from "./words";

/**
 * What hangs off an idea, by the keys lib/privacy/delete-idea.ts `countIdeaHoldings` answers with (the table's name, and
 * `Table.column` for a record that stays with its link cleared). Counts only, as `GET /api/ventures/<id>/holdings` sends them.
 */
export type IdeaHoldings = Readonly<Record<string, number>>;

/**
 * The two lists the first question shows, in the words file's own words (lib/ventures/words.ts `deleteIdea.first`): what
 * goes with the idea, and what stays. A line is left out when its count is none, so the question never says "0 figures".
 * Kept out of the component because the table names are keys, not words the screen shows (tests/cockpit-own-words.spec.ts).
 */
export function deleteIdeaLines(holdings: IdeaHoldings): { goes: string[]; stays: string[] } {
  const words = venturesWords.deleteIdea.first;
  const n = (key: string) => holdings[key] ?? 0;
  const lines = (candidates: readonly (string | null)[]) => candidates.filter((line): line is string => line !== null);
  return {
    goes: lines([
      words.goesAlways,
      n("VentureLink") > 0 ? words.goesLinks(n("VentureLink")) : null,
      n("StepProgress") > 0 ? words.goesSteps(n("StepProgress")) : null,
      n("Figure") > 0 ? words.goesFigures(n("Figure")) : null,
      n("WatchedBusiness") > 0 ? words.goesWatched(n("WatchedBusiness")) : null,
    ]),
    stays: lines([
      n("Expense.ventureId") > 0 ? words.staysExpenses(n("Expense.ventureId")) : null,
      n("PersonStatement.ventureId") > 0 ? words.staysSentence : null,
    ]),
  };
}
