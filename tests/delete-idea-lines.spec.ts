/**
 * The first question of "Delete this idea" (S2.5.51, pull request 1): what goes with the idea and what stays, from the
 * counts the holdings route answers with. Nothing says "0 figures", and nothing is said that the counts don't hold.
 */
import { describe, expect, it } from "vitest";

import { deleteIdeaLines } from "@/lib/ventures/delete-idea-lines";
import { venturesWords } from "@/lib/ventures/words";

const NONE = { VentureLink: 0, ScenarioState: 1, StepProgress: 0, Figure: 0, WatchedBusiness: 0, "Expense.ventureId": 0, "PersonStatement.ventureId": 0 };

describe("deleteIdeaLines", () => {
  it("an idea holding nothing else goes with its own words only, and nothing stays", () => {
    expect(deleteIdeaLines(NONE)).toEqual({ goes: [venturesWords.deleteIdea.first.goesAlways], stays: [] });
  });

  it("names each kind of thing that hangs off the idea, with its count", () => {
    const { goes } = deleteIdeaLines({ ...NONE, VentureLink: 2, StepProgress: 3, Figure: 1, WatchedBusiness: 4 });
    expect(goes).toEqual([
      venturesWords.deleteIdea.first.goesAlways,
      "2 links to other ideas",
      "your progress on 3 steps",
      "1 figure",
      "4 businesses you're watching for it",
    ]);
  });

  it("says what stays: expense records with their count, and the sentence, only when there are some", () => {
    expect(deleteIdeaLines({ ...NONE, "Expense.ventureId": 2 }).stays).toEqual([venturesWords.deleteIdea.first.staysExpenses(2)]);
    expect(deleteIdeaLines({ ...NONE, "PersonStatement.ventureId": 1 }).stays).toEqual([venturesWords.deleteIdea.first.staysSentence]);
    expect(deleteIdeaLines({ ...NONE, "Expense.ventureId": 1, "PersonStatement.ventureId": 1 }).stays).toHaveLength(2);
  });

  it("never prints a zero count, whatever the data file holds", () => {
    const { goes, stays } = deleteIdeaLines(NONE);
    for (const line of [...goes, ...stays]) expect(line).not.toMatch(/(^|\s)0\s/);
  });

  it("keeps the singular where the count is one", () => {
    expect(deleteIdeaLines({ ...NONE, VentureLink: 1, StepProgress: 1, WatchedBusiness: 1 }).goes).toEqual([
      venturesWords.deleteIdea.first.goesAlways,
      "1 link to other ideas",
      "your progress on 1 step",
      "1 business you're watching for it",
    ]);
  });

  it("a count the route never sends counts as none", () => {
    expect(deleteIdeaLines({}).goes).toEqual([venturesWords.deleteIdea.first.goesAlways]);
  });
});
