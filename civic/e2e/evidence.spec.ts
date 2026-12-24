import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

/** Photos and videos in a real browser: kept, checked, covered, saved, and never sent. */
const file = (name: string) => path.join(__dirname, "..", "tests", "fixtures", "evidence", name);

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

const saved = async (page: Page, button: string) => {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: button }).click()]);
  return { name: download.suggestedFilename(), bytes: readFileSync(await download.path()) };
};

test("a photo added to a question is read, remembered, and listed in the saved case file", async ({ page }) => {
  const problems = watch(page);
  await page.goto("/questions?rule=split");
  await page.locator("main li a").first().click();
  await page.waitForURL(/\/questions\/.+/);
  const question = (await page.getByRole("heading", { level: 1 }).innerText()).trim();
  await page.getByLabel("Add photos or videos").setInputFiles(file("with-details.jpg"));
  const list = page.getByTestId("evidence-list");
  await expect(list).toContainText("2026-07-01 at 14:00 UTC−6");
  await expect(list).toContainText("53.5338, -113.5065");
  await expect(list).toContainText("Pretend Camera One");
  expect(await list.locator("img").first().evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(320);
  await page.getByLabel("How it came to you").fill("I took it");
  await page.getByLabel("What it shows, and nothing more").fill("A post and its shadow");

  await page.reload();
  await expect(page.getByLabel("What it shows, and nothing more")).toHaveValue("A post and its shadow");
  const { bytes } = await saved(page, "Save the case file");
  const text = bytes.toString("utf8");
  expect(text).toContain("## Photos and videos");
  expect(text).toMatch(/Fingerprint \(SHA-256\): [0-9a-f]{64}/);
  expect(text).toContain("What it shows: A post and its shadow");

  await page.goto("/evidence");
  await expect(page.getByRole("heading", { name: "On your questions" })).toBeVisible();
  await expect(page.getByRole("link", { name: question.slice(0, 40) })).toBeVisible(); // In words, not a code.
  await expect(page.getByRole("link", { name: /\(1 file\)$/ })).toHaveAttribute("href", /\/questions\/.+#evidence/);
  expect(problems).toEqual([]);
});

test("the sun check starts from the file, and answers a time and place typed in", async ({ page }) => {
  await page.goto("/evidence");
  await page.getByLabel("Add photos or videos").setInputFiles(file("with-details.jpg"));
  await page.getByText("Check the shadows against the sun").click();
  const card = page.getByTestId("evidence-list");
  await expect(card).toContainText("The sun was 59° up, in the south.");
  await expect(card).toContainText("UTC−6, which the camera wrote down");
  await page.getByLabel("Date and time").fill("2024-12-21T23:00");
  await expect(card).toContainText("it was dark");
  await expect(card).toContainText("UTC−7, Alberta’s clock that day");
  await page.getByLabel("Place, as two numbers from a map").fill("the north gate");
  await expect(card).toContainText("That isn’t a latitude and longitude");
});

test("copies are pointed out, the same file isn't added twice, and other files are refused", async ({ page }) => {
  await page.goto("/evidence");
  const picker = page.getByLabel("Add photos or videos");
  await picker.setInputFiles([file("with-details.jpg"), file("smaller-copy.jpg")]);
  await expect(page.getByTestId("evidence-list")).toContainText("It looks almost the same as smaller-copy.jpg");
  await expect(page.getByTestId("evidence-list")).toContainText("Messaging apps and social sites take them out, so this is ordinary");
  await picker.setInputFiles([
    { name: "with-details.jpg", mimeType: "image/jpeg", buffer: readFileSync(file("with-details.jpg")) },
    { name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF") },
  ]);
  await expect(page.getByText("with-details.jpg is already here.")).toBeVisible();
  await expect(page.getByText("notes.pdf isn't a photo or video this browser knows.")).toBeVisible();
  await expect(page.getByTestId("evidence-list").locator(":scope > li")).toHaveCount(2);
});

test("a covered copy hides what was marked and leaves out the date and place", async ({ page }) => {
  await page.goto("/evidence");
  await page.getByLabel("Add photos or videos").setInputFiles(file("with-details.jpg"));
  await page.getByText("Cover faces and plates before you share it").click();
  await expect(page.getByRole("button", { name: "Save a copy without the date and place" })).toBeVisible();
  const board = page.getByTestId("cover-board");
  await board.scrollIntoViewIfNeeded();
  const box = (await board.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.25);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.75, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByText("1 covered.")).toBeVisible();
  const { name, bytes } = await saved(page, "Save a covered copy");
  expect(name).toBe("covered-picture.jpg");
  expect(bytes.includes("Exif")).toBe(false);
  expect(bytes.includes("Pretend")).toBe(false);
  // The house in the middle of the block is black now, and the sky outside it isn't.
  const colours = await page.evaluate(async (data) => {
    const picture = await createImageBitmap(new Blob([new Uint8Array(data)], { type: "image/jpeg" }));
    const pen = Object.assign(document.createElement("canvas"), { width: picture.width, height: picture.height }).getContext("2d")!;
    pen.drawImage(picture, 0, 0);
    return [[85, 120], [280, 20]].map(([x, y]) => [...pen.getImageData(x, y, 1, 1).data].slice(0, 3));
  }, [...bytes]);
  expect(Math.max(...colours[0])).toBeLessThan(12);
  expect(Math.min(...colours[1])).toBeGreaterThan(100);
  const original = await saved(page, "Save the original");
  expect(original.bytes.equals(readFileSync(file("with-details.jpg")))).toBe(true);
});

test("a moment kept from a video points back at the video, and both can be removed", async ({ page }) => {
  const problems = watch(page);
  await page.goto("/evidence");
  await page.getByLabel("Add photos or videos").setInputFiles(file("with-details.mp4"));
  const cards = page.getByTestId("evidence-list").locator(":scope > li");
  await expect(cards).toContainText(["2026-07-01 at 14:00 in Alberta (2026-07-01 at 20:00 UTC)"]);
  const film = page.locator("video");
  await expect.poll(() => film.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2);
  await film.evaluate((v: HTMLVideoElement) => new Promise((done) => { v.onseeked = done; v.currentTime = 1; }));
  await page.getByRole("button", { name: "Keep this moment as a picture" }).click();
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(1)).toContainText("with-details.mp4, 1.0 seconds in");
  await expect(cards.nth(0)).toContainText("Kept the moment at 1.0 s. It's at the end of this list.");
  await expect.poll(() => cards.nth(1).locator("img").first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(160);

  await cards.nth(0).getByRole("button", { name: "Remove with-details.mp4" }).click();
  await expect(cards.nth(0).getByRole("button", { name: "Remove it" })).toBeFocused();
  await cards.nth(0).getByRole("button", { name: "Keep it" }).click();
  await expect(cards.nth(0).getByRole("button", { name: "Remove with-details.mp4" })).toBeFocused();
  // Held down, Enter repeats. It opens the question and must not answer it.
  for (let i = 0; i < 4; i++) await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(cards.nth(0).getByRole("button", { name: "Remove it" })).toBeFocused();
  await expect(cards).toHaveCount(2);
  await page.keyboard.press("Enter");
  await expect(cards).toHaveCount(1);
  await expect(page.getByRole("status").filter({ hasText: "with-details.mp4 removed." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your files" })).toBeFocused();
  await page.getByRole("button", { name: "Clear what this browser kept" }).click();
  await page.getByRole("button", { name: "Clear them" }).click();
  await page.waitForLoadState();
  await expect(page.getByTestId("evidence-list")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("evidence-list")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("the page fits a phone with files on it, and says what it won't do", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/evidence");
  await page.getByLabel("Add photos or videos").setInputFiles([
    // The shape of name a social site gives, twice, so each card names the other in a sentence.
    { name: "463285012_1049573286810938_8123456789012345678_n.jpg", mimeType: "image/jpeg", buffer: readFileSync(file("with-details.jpg")) },
    { name: "PXL_20260701_201533123.PORTRAIT.ORIGINAL.jpg", mimeType: "image/jpeg", buffer: readFileSync(file("smaller-copy.jpg")) },
    { name: "clip.mp4", mimeType: "video/mp4", buffer: readFileSync(file("with-details.mp4")) },
  ]);
  await expect(page.getByTestId("evidence-list").locator(":scope > li")).toHaveCount(3);
  await expect(page.getByText(/looks almost the same as/)).toHaveCount(2);
  await expect(page.getByText("Look closer")).toHaveCount(3);
  await page.locator("main details").evaluateAll((all) => all.forEach((d) => ((d as HTMLDetailsElement).open = true)));
  const boards = page.getByTestId("cover-board");
  await expect(boards).toHaveCount(2);
  // A tall photo can fill a phone, so a finger on it must still scroll the page and zoom.
  expect(await boards.first().evaluate((b) => getComputedStyle(b).touchAction)).toBe("pan-y pinch-zoom");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await expect(page.getByText("There is no face search here")).toBeVisible();
  await expect(page.getByText("Never add a sexual picture or video of anyone under 18, even as proof.")).toBeVisible();
});

test("a face can be covered without a mouse", async ({ page }) => {
  await page.goto("/evidence");
  await page.getByLabel("Add photos or videos").setInputFiles(file("with-details.jpg"));
  await page.getByText("Cover faces and plates before you share it").press("Enter");
  await expect(page.getByAltText("The picture to cover")).toBeVisible();
  await page.getByRole("button", { name: "Add a block" }).press("Enter");
  await page.getByLabel("From the left, %").press("Home");
  await page.getByLabel("Width, %").press("End");
  await page.getByLabel("From the top, %").press("Home");
  await page.getByLabel("Height, %").press("End");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save a covered copy" }).press("Enter")]);
  const lightest = await page.evaluate(async (data) => {
    const picture = await createImageBitmap(new Blob([new Uint8Array(data)], { type: "image/jpeg" }));
    const pen = Object.assign(document.createElement("canvas"), { width: picture.width, height: picture.height }).getContext("2d")!;
    pen.drawImage(picture, 0, 0);
    return pen.getImageData(0, 0, picture.width, picture.height).data.reduce((most, v, i) => (i % 4 === 3 ? most : Math.max(most, v)), 0);
  }, [...readFileSync(await download.path())]);
  expect(lightest).toBe(0);
  const off = page.getByRole("button", { name: "Take off the last block" });
  await off.press("Enter");
  await expect(off).toBeFocused();
});

test("an iPhone's name in capitals is kept, an empty file isn't, and a day without a time says so", async ({ page }) => {
  await page.goto("/evidence");
  const picker = page.getByLabel("Add photos or videos");
  await picker.focus();
  await picker.setInputFiles([
    { name: "IMG_4021.HEIC", mimeType: "", buffer: readFileSync(file("with-details.heic")) },
    { name: "lost.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(0) },
  ]);
  await expect(page.getByText("lost.jpg is empty, so the copy or download didn't finish.")).toBeVisible();
  await expect(picker).toBeFocused();
  const cards = page.getByTestId("evidence-list").locator(":scope > li");
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("2026-07-01 at 14:00 UTC−6");
  await expect(cards).toContainText("This browser can’t show this kind of file. It is kept");

  const when = page.getByLabel("When it was taken, as far as you know");
  await when.click({ position: { x: 14, y: 20 } });
  await page.keyboard.type("07012026");
  await page.getByLabel("How it came to you").click();
  await expect(page.getByText("Add a time too, or this date won't be kept.")).toBeVisible();
  await when.fill("2026-07-01T14:00");
  await expect(page.getByText("Add a time too, or this date won't be kept.")).toHaveCount(0);

  await page.getByLabel("Where it was taken, as far as you know").fill("123 Elm Street");
  await expect(page.getByText("Take out anyone's contact details or address before you share this file.")).toBeVisible();
});

test("two tabs don't erase each other's words, and clearing one clears both", async ({ page, context }) => {
  await page.goto("/questions?rule=split");
  await page.locator("main li a").first().click();
  await page.waitForURL(/\/questions\/.+/);
  await page.getByLabel("Add photos or videos").setInputFiles(file("with-details.jpg"));
  await expect(page.getByTestId("evidence-list")).toBeVisible();
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.getByTestId("evidence-list")).toBeVisible();

  await page.getByLabel("What it shows, and nothing more").fill("Typed in the first tab");
  await page.getByLabel("What came back, and when").first().fill("Step one, first tab");
  await other.getByLabel("How it came to you").fill("Typed in the second tab");
  await other.getByLabel("What came back, and when").nth(1).fill("Step two, second tab");
  // The same box, in a tab that was opened before the words were there. Coming back to a tab fires "focus".
  await expect(other.getByLabel("What came back, and when").first()).toHaveValue("Step one, first tab");
  await other.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(other.getByLabel("What it shows, and nothing more")).toHaveValue("Typed in the first tab");
  await page.reload();
  await expect(page.getByLabel("What it shows, and nothing more")).toHaveValue("Typed in the first tab");
  await expect(page.getByLabel("How it came to you")).toHaveValue("Typed in the second tab");
  await expect(page.getByLabel("What came back, and when").first()).toHaveValue("Step one, first tab");
  await expect(page.getByLabel("What came back, and when").nth(1)).toHaveValue("Step two, second tab");

  await page.getByRole("button", { name: "Clear what this browser kept" }).click();
  await page.getByRole("button", { name: "Clear them" }).click();
  for (const tab of [page, other]) {
    await expect(tab.getByTestId("evidence-list")).toHaveCount(0);
    await expect(tab.getByLabel("What came back, and when").first()).toHaveValue("");
  }
});

test("a finger that scrolls past the sliders doesn't move the block off the face", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto("/evidence");
  await page.getByLabel("Add photos or videos").setInputFiles(file("with-details.jpg"));
  await page.getByText("Cover faces and plates before you share it").tap();
  await page.getByRole("button", { name: "Add a block" }).tap();
  const slider = page.getByLabel("From the top, %");
  await slider.scrollIntoViewIfNeeded();
  const [before, box] = [await page.evaluate(() => window.scrollY), (await slider.boundingBox())!];
  const touch = await context.newCDPSession(page);
  const [x, y] = [box.x + box.width * 0.85, box.y + box.height / 2];
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= 10; i++) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - i * 15 }] });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before + 50);
  await expect(slider).toHaveValue("40");
  await context.close();
});
