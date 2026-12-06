/**
 * Delete this idea…, on the foot of an idea's card on Your futures (story S2.5.51, pull request 1; the maintainer's
 * pick d1 A of 2026-12-06), in a real browser against the production build. One idea goes by itself: asked twice,
 * with what goes and what stays shown first, and nothing else is touched. Names are invented and each run makes its
 * own, so a retried run (which finds the first run's rows) still passes.
 *
 * Not tested here, because nothing was built for them: deleting the typed sentence or the expense records with the
 * idea (d2 and d3, no letter pressed). Today's rules stand, and this test pins them: the sentence stays among the
 * person's statements, and the record stays, tied to no idea.
 */
import { expect, test, type Page } from "@playwright/test";

/** The computer's own day, as the page measures it. */
const today = () => new Date().toLocaleDateString("en-CA");

/** An invented Alberta idea, saved the way the intake saves one; returns its id. `firstWords` is the sentence typed for it. */
async function saveIdea(page: Page, name: string, firstWords?: { text: string; saidAt: string }): Promise<string> {
  const scenario = {
    id: `delete-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    profile: {
      name,
      type: "service",
      province: "AB",
      targetRevenueY1: 20_000,
      targetRevenueY3: 60_000,
      structure: "sole-prop",
      structureSource: "assumed",
      employmentStatus: "employee",
      hireFirst: false,
      activityTags: ["Software / SaaS"],
      stage: "idea",
    },
    state: {
      activeBranches: { gstTiming: "stage-2b-mandatory-gst-registration", incorporationTiming: "stage-3a-incorporation-80k-net" },
    },
  };
  const saved = await page.request.post("/api/scenario/save", { data: { scenario, ...(firstWords ? { firstWords } : {}) } });
  expect(saved.ok()).toBe(true);
  return ((await saved.json()) as { ventureId: string }).ventureId;
}

const cardOf = (page: Page, name: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name, level: 2, exact: true }) });

test("Delete this idea… asks twice and deletes only that idea; its expense record and typed sentence stay, tied to no idea", async ({ page }) => {
  const stamp = `${Date.now()}`;
  const DOOMED = `Invented — delete test ${stamp}`;
  const KEPT = `Invented — delete test, the other one ${stamp}`;
  const SENTENCE = `Invented sentence for the delete test ${stamp}`;
  const PAYEE = `Example Courier delete test ${stamp}`;

  const doomedId = await saveIdea(page, DOOMED, { text: SENTENCE, saidAt: today() });
  const keptId = await saveIdea(page, KEPT);
  const linked = await page.request.post(`/api/ventures/${doomedId}/links`, { data: { toId: keptId, kind: "related", note: "" } });
  expect(linked.ok()).toBe(true);
  const proposed = await page.request.post("/api/expenses/propose", {
    data: { ventureId: doomedId, source: { kind: "agent", label: "an outside agent" }, expenses: [{ date: today(), amountCents: 1_850, paidTo: PAYEE, whatFor: "parcel" }] },
  });
  expect(proposed.status()).toBe(201);

  // Only DotAmi's own page may delete: a caller that is not the page is refused, and nothing goes.
  const outside = await page.request.delete(`/api/ventures/${keptId}`, { data: { seen: {} } });
  expect(outside.status()).toBe(403);

  await page.goto("/ventures");
  const card = cardOf(page, DOOMED);
  await expect(card).toBeVisible();
  // The card on screen is the idea's own, and the other idea's card has its own button.
  await expect(cardOf(page, KEPT).getByRole("button", { name: "Delete this idea…" })).toBeVisible();

  // The first question: what goes with the idea, what stays, with the counts read from the data file.
  await card.getByRole("button", { name: "Delete this idea…" }).click();
  const first = card.getByRole("heading", { name: `Delete “${DOOMED}”?`, level: 3 });
  await expect(first).toBeVisible();
  await expect(card).toContainText("its name, notes, answers and the road it is drawn on");
  await expect(card).toContainText("1 link to other ideas");
  await expect(card).toContainText("1 expense record you added for it, as “not attached yet”");
  await expect(card).toContainText("the sentence you typed on the front door for it, among your statements, tied to no idea");
  await expect(card).toContainText("Safety copies already in the backups folder still hold this idea");

  // Keep it: nothing changes, and the button is back.
  await card.getByRole("button", { name: "Keep it" }).click();
  await expect(first).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Delete this idea…" })).toBeVisible();

  // The second question, answered No: nothing changes either, and a reload still has the idea.
  await card.getByRole("button", { name: "Delete this idea…" }).click();
  await card.getByRole("button", { name: "Continue" }).click();
  await expect(card.getByRole("heading", { name: `Delete “${DOOMED}” for good?`, level: 3 })).toBeVisible();
  await expect(card).toContainText("Nothing in DotAmi brings it back. Only a backup you saved somewhere else could.");
  await card.getByRole("button", { name: "No, keep it" }).click();
  await expect(card.getByRole("button", { name: "Delete this idea…" })).toBeVisible();
  await page.reload();
  await expect(cardOf(page, DOOMED)).toBeVisible();
  await expect(cardOf(page, KEPT)).toContainText(DOOMED);

  // Yes: that idea goes, and the card says what was done and stays until it is closed.
  await card.getByRole("button", { name: "Delete this idea…" }).click();
  await card.getByRole("button", { name: "Continue" }).click();
  await card.getByRole("button", { name: "Yes, delete it" }).click();
  await expect(card).toContainText(`“${DOOMED}” is deleted.`);
  await expect(card).toContainText("Its words are wiped from DotAmi's data file.");
  await card.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("heading", { name: DOOMED, level: 2, exact: true })).toHaveCount(0);

  // The other idea is still there, and its link to the deleted one went with it.
  const other = cardOf(page, KEPT);
  await expect(other).toBeVisible();
  await expect(other).not.toContainText(DOOMED);
  await expect(other).toContainText("None yet.");

  // A fresh read of everything: the idea is gone, the record stays tied to no idea, the sentence stays.
  await page.reload();
  await expect(page.getByRole("heading", { name: DOOMED, level: 2, exact: true })).toHaveCount(0);
  await expect(cardOf(page, KEPT)).toBeVisible();
  const ideas = (await (await page.request.get("/api/ventures")).json()) as { ventures: { id: string }[] };
  expect(ideas.ventures.map((v) => v.id)).not.toContain(doomedId);
  expect(ideas.ventures.map((v) => v.id)).toContain(keptId);
  const records = (await (await page.request.get("/api/expenses")).json()) as { expenses: { paidTo: string; ventureId: string | null }[] };
  expect(records.expenses.find((e) => e.paidTo === PAYEE)).toMatchObject({ ventureId: null });
  const statements = (await (await page.request.get("/api/person/statements")).json()) as { statements: { text: string }[] };
  expect(statements.statements.map((s) => s.text)).toContain(SENTENCE);

  // And the idea can't be deleted twice: the server says it isn't there.
  const again = await page.request.get(`/api/ventures/${doomedId}/holdings`);
  expect(again.status()).toBe(404);
});
