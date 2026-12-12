import { test, expect } from "@playwright/test";

const details = (page) => page.getByRole("complementary", { name: "Details" });

// A folder with two targets, and one classwork of the given type covering
// them, selected in the open folder.
async function folderWithItem(page, type) {
  await page.goto("/#/classwork");
  await page.evaluate(async (type) => {
    const c = await import("/src/data/classwork.js");
    const db = await import("/src/data/db.js");
    const t1 = await c.saveTarget({ text: "I can roll even coils.", standardIds: [] });
    const t2 = await c.saveTarget({ text: "I can join coils with score and slip.", standardIds: [] });
    const u = await c.createUnit({ grade: "5" });
    await c.saveUnit({ ...u, title: "Coil pots", targetIds: [t1.id, t2.id] });
    const item = await c.createItem({ unitId: u.id, type });
    await c.saveItem({ ...item, title: "Build the pot", targetIds: [t1.id, t2.id] });
    await db.setSetting("classworkSelection", { unitId: u.id, itemId: item.id, level: "open" });
  }, type);
  await page.reload(); // the page opens the remembered folder and classwork
  await expect(details(page).getByLabel("Title")).toHaveValue("Build the pot");
}

test("each type starts with sensible scoring", async ({ page }) => {
  await folderWithItem(page, "project-work");
  const scoring = details(page).locator("#i-scoring");
  await expect(scoring).toHaveValue("rubric");
  // A new rubric has one criterion per target the work covers.
  await expect(details(page)).toContainText("Rubric · 2 criteria");
  await expect(details(page)).toContainText("up to 8 points");

  await details(page).getByLabel("Type").selectOption({ label: "Exit ticket" });
  await expect(scoring).toHaveValue("quick:range");
  await expect(details(page)).toContainText("Simple range · 0 to 4");
  await details(page).getByLabel("Type").selectOption({ label: "Lesson / work day" });
  await expect(scoring).toHaveValue("none");
});

test("edit a rubric: levels, descriptors, weights, a new criterion", async ({ page }) => {
  await folderWithItem(page, "project-work");
  await page.keyboard.press("e");
  const dialog = page.getByRole("dialog", { name: "Rubric: Build the pot" });
  await expect(dialog).toBeVisible();

  await dialog.getByLabel("Level 1 label").fill("Mastered");
  await dialog.getByLabel("I can roll even coils.: Mastered").fill("Coils are even all the way around.");
  await dialog.getByLabel("Criterion 2 weight").fill("2");
  await dialog.getByRole("button", { name: "+ Add criterion" }).click();
  await expect(dialog.getByLabel("Criterion 3 name")).toBeFocused();
  await page.keyboard.type("Craftsmanship");
  await expect(dialog.getByRole("status")).toContainText("Up to 16 points"); // 4×1 + 4×2 + 4×1
  await dialog.getByRole("button", { name: "Done" }).click();

  await expect(details(page)).toContainText("Rubric · 3 criteria · 4 (Mastered) to 0 (Not yet) · up to 16 points");
  // The full page lists the criteria, one per target plus the new one.
  await page.getByRole("group", { name: "Timeline" }).locator(".ftl-bar").first().dblclick();
  const criteria = page.locator("main .criteria-line li");
  await expect(criteria).toHaveText(["I can roll even coils.", /^I can join coils with score and slip\.\s*×2$/, "Craftsmanship"]);
  await page.keyboard.press("Escape"); // back to the open folder
  await expect(details(page)).toBeVisible();

  await page.reload();
  await expect(details(page)).toContainText("up to 16 points");
  await details(page).getByRole("button", { name: /Edit rubric/ }).click();
  await expect(page.getByRole("dialog").getByLabel("I can roll even coils.: Mastered")).toHaveValue("Coils are even all the way around.");
});

test("renumbering a level keeps its descriptions; duplicate numbers are refused", async ({ page }) => {
  await folderWithItem(page, "project-work");
  await details(page).getByRole("button", { name: /Edit rubric/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("I can roll even coils.: Exceeds").fill("Even coils.");
  await dialog.getByLabel("Level 1 number").fill("5");
  await dialog.getByLabel("Level 1 number").press("Tab");
  await expect(dialog.getByLabel("I can roll even coils.: Exceeds")).toHaveValue("Even coils.");

  await dialog.getByLabel("Level 2 number").fill("5");
  await dialog.getByLabel("Level 2 number").press("Tab");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Two levels have the same number. Each level needs its own.");
});

test("quick scales: switch to complete/partial/missing and rename a level", async ({ page }) => {
  await folderWithItem(page, "do-now");
  const scoring = details(page).locator("#i-scoring");
  await scoring.selectOption({ label: "Complete / partial / missing" });
  await expect(details(page)).toContainText("2 Complete · 1 Partial · 0 Missing");
  await details(page).getByRole("button", { name: /Edit scale/ }).click();
  const dialog = page.getByRole("dialog", { name: "Scale: Build the pot" });
  await dialog.getByLabel("Level 3 label").fill("Not turned in");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(details(page)).toContainText("0 Not turned in");
});

test("closing the editor with changes asks first", async ({ page }) => {
  await folderWithItem(page, "project-work");
  await details(page).getByRole("button", { name: /Edit rubric/ }).click();
  const dialog = page.getByRole("dialog", { name: "Rubric: Build the pot" });
  await dialog.getByLabel("Level 1 label").fill("Changed");
  await page.keyboard.press("Escape");
  const ask = page.getByRole("dialog", { name: "Discard your changes?" });
  await ask.getByRole("button", { name: "Keep editing" }).click();
  await expect(dialog.getByLabel("Level 1 label")).toHaveValue("Changed");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await ask.getByRole("button", { name: "Discard changes" }).click();
  await expect(dialog).toBeHidden();
  await expect(details(page)).toContainText("4 (Exceeds)");
});

test("max score adds the top level times each weight", async ({ page }) => {
  await page.goto("/#/settings");
  const results = await page.evaluate(async () => {
    const r = await import("/src/data/rubrics.js");
    const rubric = { kind: "rubric", levels: r.DEFAULT_LEVELS, criteria: [{ weight: 1 }, { weight: 2 }, { weight: 0.5 }] };
    return [r.maxScore(rubric), r.maxScore(r.quickScoring("cpm")), r.maxScore({ kind: "none" })];
  });
  expect(results).toEqual([14, 2, 0]);
});

test("simple range: set its ends in the panel; E goes to the first box", async ({ page }) => {
  await folderWithItem(page, "do-now");
  await expect(details(page).locator("#i-scoring")).toHaveValue("quick:range");
  await expect(details(page).getByRole("button", { name: /Edit scale/ })).toHaveCount(0);
  await details(page).getByLabel("Highest score").fill("10");
  await details(page).getByLabel("Highest score").press("Tab");
  await expect(details(page)).toContainText("Simple range · 0 to 10");
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listAllItems())[0].scoring.levels.length)).toBe(11);
});

test("Shift+E: every field of the classwork at once, saved on Done", async ({ page }) => {
  await folderWithItem(page, "do-now");
  await page.keyboard.press("Shift+E");
  const dialog = page.getByRole("dialog", { name: "Edit: Build the pot" });
  await expect(dialog.getByRole("heading", { name: "What it is" })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Scoring" })).toBeVisible();
  await dialog.getByLabel("Title").fill("Roll the coils");
  await dialog.getByLabel("Lesson notes").fill("Demo first.");
  await dialog.getByRole("button", { name: /Done/ }).click();
  await expect(dialog).toBeHidden();
  await expect(details(page).getByLabel("Title")).toHaveValue("Roll the coils");
});

test("Shift+E on a folder's cover: every field of the folder at once", async ({ page }) => {
  await folderWithItem(page, "do-now");
  await page.keyboard.press("Escape"); // let go of the classwork
  await page.keyboard.press("Escape"); // open folder → cover
  await expect(page.locator(".plans-cover")).toBeVisible();
  await page.keyboard.press("Shift+E");
  const folder = page.getByRole("dialog", { name: "Edit: Coil pots" });
  await expect(folder.getByRole("heading", { name: "Standards and targets" })).toBeVisible();
  await expect(folder.getByRole("heading", { name: "Timeline" })).toBeVisible();
  await expect(folder.getByRole("heading", { name: "Done" })).toHaveCount(0);
  await folder.getByLabel("Title", { exact: true }).fill("Coil vessels");
  await page.keyboard.press("Escape");
  await expect(folder).toBeHidden();
  await expect(page.locator(".plans-path-line")).toHaveText("All folders ▸ Coil vessels");
});
