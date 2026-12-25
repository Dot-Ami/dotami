import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

/** The real-records side of the app, in a browser, on a database where every name is invented. */
function watch(page: Page) {
  const problems: string[] = [];
  page.on("request", (r) => {
    if (!/^(http:\/\/127\.0\.0\.1:3201\/|data:|blob:)/.test(r.url())) problems.push(`left this computer: ${r.url()}`);
    if (r.method() !== "GET") problems.push(`${r.method()} ${r.url()}`);
  });
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(String(e)));
  return problems;
}

test("every screen opens cleanly, fits a phone, and carries the right label", async ({ page }) => {
  const problems = watch(page);
  await page.goto("/questions");
  const question = (await page.locator("main li a").first().getAttribute("href"))!;
  for (const width of [1100, 360]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["/", "/money", "/money/ministry?name=Examples+and+Samples&year=2025", "/money/paid", "/money/paid?year=2025&department=Testing", "/money/search?q=invented", "/org/fabricated-software", "/questions", question, "/evidence", "/say", "/report", "/learn", "/data", "/method"]) {
      const answer = await page.goto(path);
      expect(answer!.status(), path).toBe(200);
      await expect(page.locator("h1"), path).toHaveCount(1);
      await expect(page.getByTestId("demo-banner"), path).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${path} at ${width}`).toBeLessThanOrEqual(0);
    }
  }
  expect(problems).toEqual([]);
});

test("no amount is cut off by the edge of a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const path of ["/org/invented-learning-society", "/org/faraway-federal", "/org/fabricated-software", "/money", "/money/paid", "/questions?rule=split"]) {
    await page.goto(path);
    const cut = await page.locator("main").evaluate((main) =>
      [...main.querySelectorAll("td, dd, span")].filter((e) => /^\$[\d,.]+/.test(e.textContent!.trim()) && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().right > window.innerWidth).map((e) => e.textContent),
    );
    expect(cut, path).toEqual([]);
  }
});

test("from a name to a view to a letter, and the view stays in this browser", async ({ page }) => {
  const problems = watch(page);
  await page.goto("/");
  await page.getByLabel("Company, charity, town or school board").fill("learning");
  await page.getByRole("button", { name: "See what the records say" }).click();
  await page.getByRole("link", { name: "Invented Learning Society" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Invented Learning Society");
  await expect(page.getByRole("definition").filter({ hasText: "$310,000" })).toBeVisible();
  await expect(page.getByText("after $50,000 returned or corrected")).toBeVisible();

  await page.getByRole("button", { name: "I don't like it" }).click();
  await page.getByText("A letter to start from, about public money to Invented Learning Society").click();
  const letter = page.getByRole("textbox", { name: /Make it yours/ });
  await expect(letter).toHaveValue(/\$310,000/);
  await expect(page.getByText("Fill in the parts in [brackets]")).toBeVisible();
  await letter.fill("Dear MLA, they are corrupt.");
  // A warning, not a block: it is the writer's letter.
  await expect(page.getByRole("alert").filter({ hasText: "states wrongdoing as fact" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy the letter" })).toBeEnabled();
  await letter.fill("Dear MLA, why was this paid?");
  await expect(page.getByRole("alert").filter({ hasText: "states wrongdoing as fact" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "I don't like it" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Clear what this browser kept" }).click();
  await page.getByRole("button", { name: "Clear them" }).click();
  await expect(page.getByRole("button", { name: "I don't like it" })).toHaveAttribute("aria-pressed", "false");
  expect(problems).toEqual([]);
});

test("a question carries its ordinary reasons, and a case file remembers and saves what was found", async ({ page }) => {
  const problems = watch(page);
  await page.goto("/questions?rule=split");
  await page.getByRole("link", { name: /Makebelieve Painting/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("really separate jobs?");
  await expect(page.getByRole("heading", { name: "Ordinary reasons it happens" })).toBeVisible();
  await expect(page.getByText("EX200001")).not.toHaveCount(0);
  await expect(page.getByTestId("case-summary")).toContainText("Nothing checked yet");

  const ask = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: /Ask the department/ }) });
  await ask.getByRole("combobox").selectOption("stuck");
  await expect(ask.getByText("Ask your MLA to put the same question to the minister")).toBeVisible();
  await ask.getByRole("combobox").selectOption("clears");
  await ask.getByRole("textbox").fill("Two buildings, two budgets.");
  await expect(page.getByTestId("case-summary")).toContainText("points to an ordinary reason");
  await page.reload();
  await expect(ask.getByRole("textbox")).toHaveValue("Two buildings, two budgets.");

  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save the case file" }).click();
  const text = readFileSync(await (await saving).path(), "utf8");
  expect(text).toContain("It is not a finding that anyone did wrong.");
  expect(text).toContain("Two buildings, two budgets.");
  expect(text).toContain("EX200002");
  await ask.getByRole("textbox").fill("They took a bribe.");
  await expect(page.getByRole("alert").filter({ hasText: "This says someone did wrong, as a fact" }).getByRole("link")).toHaveAttribute("href", "/report");
  await expect(page.getByRole("button", { name: "Save the case file" })).toBeEnabled();
  expect(problems).toEqual([]);
});

test("closed routes say closed, open ones say open, and a link opens its card", async ({ page }) => {
  await page.goto("/say#access-request");
  await expect(page.getByTestId("route-access-request")).toHaveAttribute("open", "");
  await expect(page.getByTestId("route-initiative")).toContainText("Closed for now");
  await expect(page.getByTestId("route-recall")).toContainText("Closed for now");
  await expect(page.getByTestId("route-budget-survey")).toContainText("Open");
  await page.getByLabel("Your riding").selectOption("Nowhere-East (invented)");
  await expect(page.getByTestId("mla")).toContainText("Wilhelmina Fictionworth");
});

test("supplier payments: who was paid, by which department, and what the list doesn't name", async ({ page }) => {
  await page.goto("/money/paid");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Suppliers Alberta’s departments paid, 2025-26");
  await expect(page.getByText("$1.25 million")).toBeVisible();
  await page.getByRole("link", { name: "Testing" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Suppliers Testing paid, 2025-26");
  await page.getByRole("link", { name: "Fabricated Software Inc." }).click();
  await expect(page.getByRole("heading", { name: "What Alberta departments paid it" })).toBeVisible();
});

test("the front page and the money page give the same total for the year", async ({ page }) => {
  await page.goto("/money");
  const total = (await page.locator("header p.tabular-nums").first().innerText()).split("\n")[0].trim();
  expect(total).toMatch(/^\$/);
  await page.goto("/");
  await expect(page.getByText(`${total} in grants in`)).toBeVisible();
});

test("choosing a year keeps the department and the public bodies that were on screen", async ({ page }) => {
  await page.goto("/money/paid?year=2025&department=Testing&public=1");
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Suppliers Testing paid, 2025-26");
  expect(new URL(page.url()).searchParams.get("public")).toBe("1");
});

test("a company only Ottawa paid gets no letter to an MLA", async ({ page }) => {
  await page.goto("/org/faraway-federal");
  await expect(page.getByText("$35,000").first()).toBeVisible();
  await page.getByRole("button", { name: "I don't like it" }).click();
  await expect(page.getByText("write to your member of Parliament, not your MLA")).toBeVisible();
  await expect(page.getByText(/A letter to start from/)).toHaveCount(0);
});

test("a question about a whole department lists its suppliers, and asks the department", async ({ page }) => {
  await page.goto("/questions?rule=urgent-long&department=Testing");
  await page.getByRole("link", { name: /^Why did Testing give 5 suppliers/ }).click();
  await expect(page.getByText("Alpha Example Aviation Ltd.").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /Find out who the company is/ })).toHaveCount(0);
});

test("a firm that is one person isn't named in a ranked list", async ({ page }) => {
  await page.goto("/money?year=2025");
  await expect(page.getByText("A firm that may be one person’s own (not named)")).toBeVisible();
  await expect(page.getByText(/glimmerstone/i)).toHaveCount(0);
});

test("no private person can be found, by page or by API", async ({ page, request }) => {
  for (const name of ["quillfeather", "wimplethorpe", "pennywhisk"]) {
    await page.goto(`/money/search?q=${name}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Nothing found");
    expect((await (await request.get(`/api/v0/money/search?q=${name}`)).json()).data).toEqual([]);
  }
});

test("the API labels real records, sends the ordinary reasons with a question, and takes no writes", async ({ request }) => {
  const list = await (await request.get("/api/v0/money/questions?rule=split")).json();
  expect(list).toMatchObject({ realRecords: true });
  expect(list.notice).toContain("never proof");
  const one = await (await request.get(`/api/v0/money/questions/${list.data[0].id}`)).json();
  expect(one.data.about.ordinary.length).toBeGreaterThan(1);
  expect((await request.get("/api/v0/money/questions?rule=nonsense")).status()).toBe(404);
  expect((await request.get("/api/v0/money/organisations/no-such-body")).status()).toBe(404);
  expect((await request.post("/api/v0/money/questions")).status()).toBe(405);

  const paid = await (await request.get("/api/v0/money/paid?year=2025&department=Testing")).json();
  expect(paid).toMatchObject({ realRecords: true, data: { year: 2025, department: "Testing" } });
  expect(JSON.stringify(paid)).not.toContain("person_named");
  expect((await request.get("/api/v0/money/paid?year=1066")).status()).toBe(404);
  expect((await request.get("/api/v0/money/paid?department=Nowhere")).status()).toBe(404);
  expect((await (await request.get("/api/v0/say")).json()).data.find((r: { id: string }) => r.id === "recall").availability.state).toBe("closed");
});
