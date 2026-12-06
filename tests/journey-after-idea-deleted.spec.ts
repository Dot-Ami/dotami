/**
 * One idea deleted by itself (S2.5.51, pull request 1): the window must forget the map it still holds for that idea,
 * and only that idea's. A map held for it would bring the idea back with the next Save, because a Save upserts on the
 * map's own id (`Venture.scenarioSeedKey`, lib/db/ensure-venture-from-scenario.ts).
 */
import { describe, expect, it } from "vitest";

import { journeyAfterIdeaDeleted } from "@/lib/journey/window-storage";
import { demoScenarios } from "../prisma/seed-data";

const [first, second] = demoScenarios;
const edited = (scenario: typeof first) => ({ ...scenario, profile: { ...scenario.profile, name: `${scenario.profile.name} (edited)` } });

describe("journeyAfterIdeaDeleted", () => {
  it("drops the map open on screen when it is the deleted idea's", () => {
    expect(journeyAfterIdeaDeleted({ scenario: first, unsavedEdits: [] }, first.id).scenario).toBeNull();
  });

  it("keeps the map open on screen when it is another idea's, the very same object", () => {
    expect(journeyAfterIdeaDeleted({ scenario: second, unsavedEdits: [] }, first.id).scenario).toBe(second);
  });

  it("drops the deleted idea's unsaved edit and keeps every other idea's, the very same objects", () => {
    const firstEdit = edited(first);
    const secondEdit = edited(second);
    const after = journeyAfterIdeaDeleted({ scenario: null, unsavedEdits: [firstEdit, secondEdit] }, first.id);
    expect(after.unsavedEdits).toHaveLength(1);
    expect(after.unsavedEdits[0]).toBe(secondEdit);
  });

  it("changes nothing when the idea isn't held at all", () => {
    const secondEdit = edited(second);
    const after = journeyAfterIdeaDeleted({ scenario: second, unsavedEdits: [secondEdit] }, "demo-never-held");
    expect(after.scenario).toBe(second);
    expect(after.unsavedEdits).toEqual([secondEdit]);
  });

  it("is keyed by the map's id, never the database row's: a row id matches nothing", () => {
    // The route answers with `scenarioSeedKey`; a cuid row id would leave the deleted idea's map held.
    const after = journeyAfterIdeaDeleted({ scenario: first, unsavedEdits: [edited(first)] }, "ckxxxxxxxxxxxxxxxxxxxxxxx");
    expect(after.scenario).toBe(first);
    expect(after.unsavedEdits).toHaveLength(1);
  });
});
