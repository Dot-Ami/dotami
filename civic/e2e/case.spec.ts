import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

/** A case in a real browser: written, joined, drawn, taken back, handed over, and never sent. Every name in it is invented. */
const photo = path.join(__dirname, "..", "tests", "fixtures", "evidence", "with-details.jpg");

function watch(page: Page) {
  const problems: string[] = [];
  page.on("request", (r) => {
    if (!/^(http:\/\/127\.0\.0\.1:3201\/|data:|blob:)/.test(r.url())) problems.push(`left this computer: ${r.url()}`);
    if (r.method() !== "GET") problems.push(`${r.method()} ${r.url()}`);
    if (/quillfeather|O'Wimple/i.test(decodeURIComponent(r.url()))) problems.push(`a person's name was sent: ${r.url()}`);
  });
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(String(e)));
  return problems;
}
const saved = async (page: Page, button: string) => {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: button }).click()]);
  return download.path();
};
const start = async (page: Page, name: string) => {
  await page.goto("/case");
  await page.getByLabel("A name for it").fill(name);
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
};
const tab = (page: Page, name: string) => page.getByRole("tab", { name }).click();
const example = async (page: Page) => {
  await page.goto("/case");
  await page.getByRole("button", { name: "Look around a made-up case" }).click();
  await expect(page.getByRole("tab", { name: "Collect" })).toBeVisible();
};

const history = (page: Page) => page.getByText(/^Everything done in this case/).click();

test("a note becomes cards, a map, a story and a file for police, and nothing leaves the computer", async ({ page }) => {
  const problems = watch(page);
  await start(page, "The pretend sign");
  await page.getByLabel("Write down what you know").fill("Zephyrine Quillfeather saw a van at Pretend Lake Hotel on March 3, 2026 at 2:30 pm. Call 780-555-0134.");
  await page.getByLabel("Someone told me").check();
  await page.getByLabel("Who told you, and when?").fill("A neighbour, that week");
  await page.getByRole("button", { name: "Keep this note" }).click();
  const found = page.getByRole("region", { name: "Found in these words" });
  await expect(found).toContainText("phone number 780-555-0134");
  await found.getByRole("listitem").filter({ hasText: "Zephyrine Quillfeather" }).getByRole("button", { name: "Add a card" }).click();
  await found.getByRole("listitem").filter({ hasText: "Pretend Lake Hotel" }).getByRole("button", { name: "Add a card" }).click();
  await expect(found.getByRole("listitem").filter({ hasText: "Zephyrine" })).toHaveCount(0);
  await found.getByRole("button", { name: "Something happened that day" }).click();
  const card = page.getByRole("dialog");
  await card.getByLabel("What happened, in a few words").fill("Van at the hotel");
  await card.getByRole("button", { name: "Save", exact: true }).click();
  await expect(card).toContainText("Saved");
  await card.getByRole("button", { name: "Join it to another card" }).click();
  await page.getByLabel("That", { exact: true }).selectOption({ label: "Pretend Lake Hotel" });
  await page.getByRole("button", { name: "happened at" }).click();
  await expect(page.getByRole("dialog")).toContainText("It will read: Van at the hotel happened at Pretend Lake Hotel");
  await expect(page.getByRole("dialog").getByRole("radio", { checked: true })).toHaveCount(0); // How it is known is for the person to say.
  await page.getByRole("dialog").getByLabel("Someone told me").check();
  await page.getByRole("button", { name: "Join them" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await tab(page, "Map");
  const map = page.getByTestId("map");
  await expect(map.getByRole("button")).toHaveCount(4);
  await map.getByRole("button", { name: /Person: Zephyrine/ }).click();
  await expect(page.getByRole("region", { name: "The card you picked" })).toContainText("is named in");
  await page.getByLabel("First card").selectOption({ label: "Zephyrine Quillfeather" });
  await page.getByLabel("Second card").selectOption({ label: "Pretend Lake Hotel" });
  await expect(page.getByTestId("path").getByRole("listitem")).not.toHaveCount(0);

  await tab(page, "Story");
  await expect(page.getByTestId("story")).toContainText("3 March 2026 at 14:30");
  await expect(page.getByTestId("there")).toContainText("Pretend Lake Hotel");

  await tab(page, "For police");
  const file = page.getByTestId("police-file");
  await expect(file).toContainText("Told: A neighbour, that week");
  await expect(file).toContainText("“Van at the hotel” happened at “Pretend Lake Hotel”");
  expect(problems).toEqual([]);

  await page.reload();
  await expect(page.getByTestId("police-file")).toContainText("Van at the hotel"); // Kept, and open where it was left.
});

test("every change is written down, and can be taken back", async ({ page }) => {
  await example(page);
  await page.getByRole("button", { name: /^Driver in the grey jacket/ }).click();
  const card = page.getByRole("dialog");
  await card.getByRole("button", { name: "Remove", exact: true }).click();
  await card.getByRole("button", { name: "Remove it" }).click();
  await expect(page.getByTestId("cards")).not.toContainText("Driver in the grey jacket");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("cards")).toContainText("Driver in the grey jacket");
  await expect(page.getByRole("button", { name: /^Driver in the grey jacket/ })).toContainText("2 links");
  await history(page);
  await expect(page.getByTestId("history")).toContainText("Took back: Removed “Driver in the grey jacket”");
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();

  // The map as the person laid it out is theirs too.
  await tab(page, "Map");
  const driver = page.getByTestId("map").getByRole("button", { name: /Driver in the grey jacket/ });
  const first = await driver.getAttribute("transform");
  await driver.focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowDown");
  const mine = first!.replace(/ (\d+)\)/, (_, y) => ` ${Number(y) + 120})`);
  await expect(driver).toHaveAttribute("transform", mine);
  await page.getByRole("button", { name: "Tidy up" }).click();
  await expect(driver).not.toHaveAttribute("transform", mine);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(driver).toHaveAttribute("transform", mine);
});

test("what happens to a photo is in the history, and Undo says it can't reach it", async ({ page }) => {
  await start(page, "The pretend post");
  await page.getByRole("button", { name: "Add a person" }).click();
  const card = page.getByRole("dialog");
  await card.getByLabel("Name, or what they looked like").fill("Zephyrine Quillfeather");
  await card.getByLabel("I saw or heard it myself").check();
  await card.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByLabel("Add photos or videos").setInputFiles(photo);
  await page.getByLabel("What it shows, and nothing more").pressSequentially("A post");
  await saved(page, "Save a backup");
  await expect(page.getByText("Kept in this browser. Backed up.")).toBeVisible();
  await page.getByLabel("What it shows, and nothing more").pressSequentially(" and its shadow");
  await expect(page.getByText("1 change since the last backup")).toBeVisible(); // Not one for each letter.
  await page.getByRole("button", { name: "Remove with-details.jpg" }).click();
  await expect(page.getByText("What you wrote beside it goes too, and so do its links.")).toBeVisible();
  await page.getByRole("button", { name: "Remove it" }).click();
  await expect(page.getByTestId("evidence-list")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Undo can’t change that. Press Undo again to take back “Added “Zephyrine Quillfeather””")).toBeVisible();
  await expect(page.getByTestId("cards")).toContainText("Zephyrine Quillfeather");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("cards")).toHaveCount(0);
  await history(page);
  for (const line of ["Added with-details.jpg", "Wrote beside with-details.jpg", "Removed with-details.jpg"]) await expect(page.getByTestId("history")).toContainText(line);
});

test("words that aren't saved yet are kept through a look at the map, a reload, Escape and another tab", async ({ page, context }) => {
  await example(page);
  await page.getByLabel("Write down what you know").fill("Half a thought about the barrels");
  await tab(page, "Map");
  await tab(page, "Collect");
  await expect(page.getByLabel("Write down what you know")).toHaveValue("Half a thought about the barrels");
  await page.reload();
  await expect(page.getByLabel("Write down what you know")).toHaveValue("Half a thought about the barrels");
  await page.getByRole("button", { name: "Keep this note" }).click(); // Nothing says yet how it is known, so it isn't kept.
  await expect(page.getByLabel("Write down what you know")).toHaveValue("Half a thought about the barrels");
  await page.getByLabel("I think so, but can’t show it yet").check();
  await page.getByRole("button", { name: "Keep this note" }).dblclick();
  await expect(page.getByLabel("Write down what you know")).toHaveValue("");
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Half a thought about the barrels/ })).toHaveCount(1);

  // Escape, more often than Chrome lets a page refuse it.
  await page.getByRole("button", { name: /^Truck leaves barrels/ }).click();
  const card = page.getByRole("dialog");
  await card.getByLabel("What you know about it").fill("It was a flatbed.");
  const asked: string[] = [];
  page.on("dialog", (d) => (asked.push(d.message()), void d.dismiss()));
  for (let i = 0; i < 4; i++) await page.keyboard.press("Escape");
  await expect(card).toBeVisible();
  expect(asked).toHaveLength(4);
  // Typing over a day empties it for a moment. The time stays.
  const [day, time] = [card.getByLabel(/^Day/).first(), card.getByLabel(/^Time/).first()];
  await expect(time).toHaveValue("21:15");
  await day.fill("");
  await day.fill("2026-03-04");
  await expect(time).toHaveValue("21:15");

  // A save that fails says so in the window, where it can be seen.
  await page.evaluate(() => {
    const real = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...given) {
      if (given[1] !== "readwrite") return real.apply(this, given);
      IDBDatabase.prototype.transaction = real;
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  await card.getByRole("button", { name: "Save", exact: true }).click();
  await expect(card.getByRole("alert")).toContainText("That wasn’t saved.");

  // Removed in another tab, with words typed here.
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByRole("button", { name: /^Truck leaves barrels/ }).click();
  await other.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
  await other.getByRole("dialog").getByRole("button", { name: "Remove it" }).click();
  await expect(card.getByRole("alert").filter({ hasText: "removed" })).toContainText("still here");
  await expect(card.getByLabel("What you know about it")).toHaveValue("It was a flatbed.");
  await card.getByRole("button", { name: "Add it again" }).click();
  await expect(other.getByTestId("cards")).toContainText("Truck leaves barrels");
});

test("pressing twice makes one, and a file can't be added to a case that was deleted", async ({ page, context }) => {
  await start(page, "Quick hands");
  await page.getByLabel("Write down what you know").fill("Zephyrine Quillfeather met Barnaby Nonesuch.");
  await page.getByLabel("I saw or heard it myself").check();
  await page.getByRole("button", { name: "Keep this note" }).click();
  const found = page.getByRole("region", { name: "Found in these words" });
  await found.getByRole("listitem").filter({ hasText: "Zephyrine" }).getByRole("button", { name: "Add a card" }).dblclick();
  await expect(page.getByRole("button", { name: /^Zephyrine Quillfeather Guess/ })).toContainText("1 link"); // One card, one link. Naming someone isn't seeing them, so it waits as a guess.
  await tab(page, "Make sense");
  await expect(page.getByTestId("checks")).toContainText("“Zephyrine Quillfeather” is marked as a guess");

  await tab(page, "Collect");
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.getByRole("heading", { level: 1 })).toBeVisible();
  // This tab doesn't hear of the deletion, the way one that was asleep wouldn't.
  await page.evaluate(() => void (BroadcastChannel.prototype.postMessage = () => {}));
  await other.evaluate(() => void (BroadcastChannel.prototype.postMessage = () => {}));
  await other.getByRole("button", { name: "Rename or delete" }).click();
  await other.getByRole("button", { name: "Delete this case" }).click();
  await other.getByRole("button", { name: "Delete it for good" }).click();
  await other.waitForURL(/\/case$/);
  await page.getByLabel("Add photos or videos").setInputFiles(photo);
  await expect(page.getByText("This case was deleted, so with-details.jpg wasn't kept.")).toBeVisible();
  const left = await other.evaluate(() => new Promise<number>((ok) => {
    const asked = indexedDB.open("civic-trace-evidence");
    asked.onsuccess = () => {
      const all = asked.result.transaction("files").objectStore("files").count();
      all.onsuccess = () => ok(all.result);
    };
  }));
  expect(left).toBe(0);
});

test("possible links are asked, kept when yes, and not asked again when no", async ({ page }) => {
  await example(page);
  await tab(page, "Make sense");
  const list = page.getByTestId("possible");
  const plate = list.locator("> li").filter({ hasText: "ABC-1234" });
  await expect(plate).toContainText("may have been copied");
  await plate.getByRole("button", { name: "Yes, join them" }).click();
  await expect(plate).toHaveCount(0);
  const haul = list.locator("> li").filter({ hasText: "Pretend Haulage Ltd.” is named" });
  await haul.getByRole("button", { name: "No", exact: true }).click();
  await expect(haul).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: /^Possible links \([1-9]/ })).toBeVisible();
  await expect(haul).toHaveCount(0);
  // The button that was pressed is gone, so the focus waits at the top of the list and not of the page.
  await list.getByRole("button", { name: "No", exact: true }).first().focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: /^Possible links/ })).toBeFocused();

  await expect(page.getByTestId("idea-summary")).toContainText("doesn’t make it true");
  await page.getByLabel("“Truck leaves barrels” and “Someone dumped waste they were paid to get rid of properly”").selectOption("against");
  await expect(page.getByTestId("idea-summary")).toContainText("doesn’t tell them apart");
  await page.getByTestId("jobs").getByLabel("Where it stands").selectOption("wall");
  await expect(page.getByTestId("wall")).toContainText("has two ends");
});

test("the folder for police holds the untouched originals, and a backup brings everything back", async ({ page }) => {
  const problems = watch(page);
  await start(page, "The pretend post");
  await page.getByLabel("Add photos or videos").setInputFiles(photo);
  await page.getByLabel("What it shows, and nothing more").fill("A post and its shadow");
  await tab(page, "Story");
  const picture = page.getByTestId("story").getByRole("img", { name: "A post and its shadow" });
  await expect(picture).toBeVisible();
  expect(await picture.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(100);
  await tab(page, "For police");
  await expect(page.getByTestId("police-file")).toContainText("What it shows, by my account: A post and its shadow");

  const inside = (zip: string) => JSON.parse(execFileSync("python3", ["-I", "-c", "import sys,zipfile,json,hashlib;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(json.dumps({n:hashlib.sha256(z.read(n)).hexdigest() for n in z.namelist()}))", zip]).toString()) as Record<string, string>;
  const sum = execFileSync("sha256sum", [photo]).toString().slice(0, 64);
  const folder = await saved(page, "Save the folder");
  expect(inside(folder)["files/1/with-details.jpg"]).toBe(sum);
  expect(Object.keys(inside(folder))).toEqual(["open this first.html", "files/1/with-details.jpg", "fingerprints.txt"]);

  // The page in the folder opens by itself and shows the picture beside it.
  const out = mkdtempSync(path.join(tmpdir(), "civic-folder-"));
  execFileSync("python3", ["-I", "-m", "zipfile", "-e", folder, out]);
  const alone = await page.context().newPage();
  await alone.goto(`file://${out}/open%20this%20first.html`);
  expect(await alone.getByRole("img", { name: "File 1" }).evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(320);
  await expect(alone.locator("body")).toContainText(sum);
  await alone.close();

  const backup = await saved(page, "Save a backup");
  await expect(page.getByText("Kept in this browser. Backed up.")).toBeVisible();
  await page.getByRole("button", { name: "Rename or delete" }).click();
  await page.getByRole("button", { name: "Delete this case" }).click();
  await page.getByRole("button", { name: "Delete it for good" }).click();
  await page.waitForURL(/\/case$/);
  await expect(page.getByTestId("cases")).toHaveCount(0);

  await page.getByLabel("Open a backup").setInputFiles({ name: "backup.zip", mimeType: "application/zip", buffer: readFileSync(backup) });
  await expect(page.getByRole("heading", { level: 1, name: "The pretend post" })).toBeVisible();
  await expect(page.getByLabel("What it shows, and nothing more")).toHaveValue("A post and its shadow");
  await expect(page.getByTestId("evidence-list")).toContainText(sum);
  expect(problems).toEqual([]);

  // One bent byte in the picture: the case opens, and says which file it left out.
  const bent = readFileSync(backup);
  bent[bent.indexOf(readFileSync(photo).subarray(0, 40)) + 1500] ^= 1;
  writeFileSync(path.join(out, "bent.zip"), bent);
  await page.goto("/case");
  await page.getByLabel("Open a backup").setInputFiles(path.join(out, "bent.zip"));
  await expect(page.getByRole("alert").filter({ hasText: "damaged" })).toContainText("with-details.jpg");
  await page.getByLabel("Open a backup").setInputFiles(photo);
  await expect(page.getByRole("alert").filter({ hasText: "backup" })).toContainText("isn’t a backup");
});

test("two tabs on one case see each other, and neither loses the other's work", async ({ page, context }) => {
  await example(page);
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByRole("button", { name: /^Zephyrine Quillfeather/ }).click();
  await other.getByRole("dialog").getByLabel("What you know about them").fill("Has the keys");
  // Changed here while the other tab has the same card open.
  await page.getByRole("button", { name: /^Zephyrine Quillfeather/ }).click();
  await page.getByRole("dialog").getByLabel("Other names or spellings, with commas between").fill("Zeph");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Saved");
  await other.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog").getByLabel("What you know about them")).toHaveValue("Has the keys");
  await expect(other.getByRole("dialog").getByLabel("Other names or spellings, with commas between")).toHaveValue("Zeph");
});

test("the map and the parts work from the keyboard, and closing a card asks before it drops words", async ({ page }) => {
  await example(page);
  await page.getByRole("tab", { name: "Collect" }).press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Map" })).toBeFocused();
  const driver = page.getByTestId("map").getByRole("button", { name: /Driver in the grey jacket/ });
  await driver.focus();
  const before = await driver.getAttribute("transform");
  await page.keyboard.press("ArrowRight");
  await expect(driver).not.toHaveAttribute("transform", before!);
  await page.keyboard.press("Enter");
  await expect(driver).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Open it" }).click();
  await page.getByRole("dialog").getByLabel("What you know about them").fill("Changed my mind");
  page.once("dialog", (d) => void d.dismiss());
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeVisible();
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open it" })).toBeFocused();
});

test("two organisations are compared in the public records, and the line that joins them is kept", async ({ page }) => {
  const problems = watch(page);
  await start(page, "Pretend suppliers");
  for (const name of ["Pretend Pumps", "Singular Widgets"]) {
    await page.getByRole("button", { name: "Add an organisation" }).click();
    const card = page.getByRole("dialog");
    await card.getByLabel("Its name").fill(name);
    await card.getByLabel("A record, photo or video shows it").check();
    await card.getByRole("button", { name: "Look it up" }).click();
    await expect(card).toContainText(`This asks the site about “${name}”, and sends nothing else.`); // Nothing in the name says it isn't a person's.
    await card.getByRole("button", { name: "It’s an organisation" }).click();
    await card.getByRole("region", { name: "Public records" }).getByRole("listitem").getByRole("button").first().click();
    await expect(card).toContainText("isn’t a sign of anything wrong");
    await card.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await tab(page, "Make sense");
  await page.getByRole("button", { name: "Compare them" }).click();
  const between = page.getByTestId("between");
  await expect(between).toContainText("So did one other.");
  await between.getByRole("button", { name: "Add this link" }).first().click();
  await tab(page, "For police");
  await expect(page.getByTestId("police-file")).toContainText("got a contract the same day as");
  await expect(page.getByTestId("police-file")).toContainText("Contracts often start on the first of a month");
  expect(problems).toEqual([]);
});

test("a person's name is never looked up, and one left out of the file for police is pointed out", async ({ page }) => {
  const problems = watch(page);
  await example(page);
  await page.getByRole("button", { name: "Add an organisation" }).click();
  const card = page.getByRole("dialog");
  await card.getByLabel("Its name").fill("zephyrine  Quillfeather");
  await card.getByRole("button", { name: "Look it up" }).click();
  await expect(card).toContainText("is on one of your cards as a person");
  await card.getByLabel("Its name").fill("Fabricated Software Inc.");
  await card.getByRole("button", { name: "Look it up" }).click();
  await expect(card.getByRole("region", { name: "Public records" }).getByRole("listitem")).toHaveCount(1); // Its name says what it is, so nothing is asked.
  page.once("dialog", (d) => void d.accept());
  await card.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: /^Zephyrine Quillfeather/ }).click();
  await page.getByRole("dialog").getByLabel(/^Leave .*out/).click();
  await expect(page.getByRole("dialog").getByLabel(/^Leave .*out/)).toBeChecked();
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await tab(page, "For police");
  await expect(page.getByRole("alert").filter({ hasText: "still in your own words" })).toContainText("Zephyrine Quillfeather");
  expect(problems).toEqual([]);

  // Paper is white, even when the screen is dark.
  await page.emulateMedia({ media: "print", colorScheme: "dark" });
  const colours = await page.getByTestId("police-file").evaluate((e) => [getComputedStyle(document.body).backgroundColor, getComputedStyle(e).color]);
  expect(colours).toEqual(["rgb(255, 255, 255)", "rgb(31, 35, 40)"]);
});

test("photos kept before there were cases are still there, and can be brought into one", async ({ page }) => {
  await page.goto("/icon.svg"); // The site's own address, with none of its code running.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok, no) => {
      const asked = indexedDB.open("civic-trace-evidence", 1);
      asked.onupgradeneeded = () => {
        asked.result.createObjectStore("items", { keyPath: "id" }).createIndex("caseId", "caseId");
        asked.result.createObjectStore("files");
      };
      asked.onsuccess = () => ok(asked.result);
      asked.onerror = no;
    });
    const tx = db.transaction(["items", "files"], "readwrite");
    tx.objectStore("items").add({ id: "old", caseId: "loose", name: "old picture.png", type: "image/png", size: 3, sha256: "0".repeat(64), addedAt: "2026-12-24T00:00:00.000Z", likeness: null, from: null, details: { readable: false, taken: null, offset: null, camera: null, software: null, place: null, saysAi: false, credentials: false }, said: { when: "", where: "", source: "", note: "Kept from before" } });
    tx.objectStore("files").add(new Blob(["old"], { type: "image/png" }), "old");
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  });
  await page.goto("/evidence");
  await expect(page.getByTestId("evidence-list")).toContainText("old picture.png");
  await start(page, "Bringing one in");
  await page.getByText("Bring in 1 file from your Photos and videos page").click();
  await page.getByRole("button", { name: "Bring in old picture.png" }).click();
  await expect(page.getByTestId("evidence-list")).toContainText("old picture.png");
  await page.goto("/evidence");
  await expect(page.getByTestId("evidence-list")).toHaveCount(0);
});

test("on a phone no part of a case slides sideways", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await example(page);
  for (const part of ["Collect", "Map", "Story", "Make sense", "For police"]) {
    await tab(page, part);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), part).toBeLessThanOrEqual(0);
  }
  await tab(page, "Map");
  const map = page.getByTestId("map");
  const card = map.getByRole("button", { name: /Pretend Haulage/ });
  // A finger lands on the shape inside. It has to say that a drag isn't a scroll.
  expect(await card.locator("rect").first().evaluate((r) => getComputedStyle(r).touchAction)).toBe("none");
  await card.tap();
  await expect(page.getByRole("region", { name: "The card you picked" })).toBeInViewport();
  await expect(page.getByRole("region", { name: "The card you picked" })).toContainText("Pretend Haulage Ltd.");
  await expect(page.getByRole("region", { name: "The card you picked" })).not.toContainText("Now press"); // The details open under the finger, and the same tap mustn't press a button in them.
  await context.close();
});
