import { expect, test } from "@playwright/test";

// Every person here is invented: tests/helpers/invented-records.ts.

test("looks up someone in public office, and keeps the name out of the page address", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Site" }).getByRole("link", { name: "Who held office" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Who held which public office?");

  const box = page.getByLabel("First and last name");
  const answer = page.getByTestId("office-answer");
  await box.fill("Wilhelmina Fictionworth");
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(answer).toContainText("Wilhelmina Fictionworth");
  await expect(answer).toContainText("Minister of Examples");
  await expect(answer.getByRole("link").first()).toHaveAttribute("href", /^https:\/\//);
  expect(page.url()).not.toContain("Fictionworth");

  // changing the name clears the old answer, so it can't be read as being about the new one
  await box.fill("Wilhelmina Nobody");
  await expect(answer).toBeEmpty();
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(answer).toContainText("That says nothing else about the person");

  // half a name isn't enough to go looking with
  await box.fill("Fictionworth");
  await page.getByRole("button", { name: "Look up" }).click();
  await expect(answer).toContainText("and a last name");
  await expect(answer).not.toContainText("Minister of");
});

test("finds the minister on a day, and doesn't say they approved anything", async ({ page }) => {
  await page.goto("/offices?department=Examples&day=2024-01-15");
  const answer = page.getByTestId("minister-answer");
  await expect(answer).toContainText("Wilhelmina Fictionworth");
  await expect(answer).toContainText("doesn’t mean they chose the supplier");

  await page.goto("/offices?department=Samples+and+Testing&day=2024-01-15");
  await expect(answer).toContainText("check before you name anyone");

  await page.goto("/offices?department=Agriculture&day=2024-01-15");
  await expect(answer).toContainText("No cabinet post on record that day");
});

test("a question leads to the minister's office without naming anyone", async ({ page, request }) => {
  const { data } = await (await request.get("/api/v0/money/questions?rule=split")).json();
  await page.goto(`/questions/${data[0].id}`);
  await expect(page.locator("main")).not.toContainText(/Fictionworth|Notreal Makebelieve|Longago/);
  await page.getByRole("link", { name: /Who was the minister/ }).click();
  await expect(page).toHaveURL(/\/offices\?department=.+&day=\d{4}-\d{2}-\d{2}#minister$/);
  await expect(page.getByTestId("minister-answer")).toBeVisible();
});

test("says who the list leaves out, on a phone too", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/offices");
  await expect(page.getByRole("heading", { name: "Who isn’t" })).toBeVisible();
  await expect(page.locator("main")).toContainText("lobbyists");
  await expect(page.locator("main")).toContainText("not all downloaded yet"); // the invented records hold two of the four lists
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
