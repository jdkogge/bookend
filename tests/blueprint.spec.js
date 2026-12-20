import { test, expect } from "@playwright/test";
import { openPage, undoKey } from "./helpers.js";

// A folder with two targets and a quiz covering both, selected in Plans.
async function openQuiz(page) {
  await openPage(page, "classwork");
  const ids = await page.evaluate(async () => {
    const w = await import("/src/data/classwork.js");
    const { setSetting } = await import("/src/data/db.js");
    const slip = await w.saveTarget({ text: "I can score and slip." });
    const glaze = await w.saveTarget({ text: "I can choose a glaze." });
    const unit = await w.createUnit({ grade: "3" });
    await w.saveUnit({ ...unit, title: "Pots", targetIds: [slip.id, glaze.id] });
    const quiz = await w.createItem({ unitId: unit.id, type: "quiz", title: "Clay quiz" });
    await w.saveItem({ ...quiz, targetIds: [slip.id, glaze.id] });
    await setSetting("classworkSelection", { unitId: unit.id, itemId: quiz.id, level: "open" });
    return { quiz: quiz.id, slip: slip.id, glaze: glaze.id };
  });
  await page.reload();
  await expect(summary(page)).toContainText("Not started");
  return ids;
}
const summary = (page) => page.locator(".blueprint-box");
const dialog = (page) => page.getByRole("dialog", { name: /^Blueprint/ });
const status = (page) => page.locator(".toolbar-status");
const savedAreas = (page, id) => page.evaluate(async (id) => (await (await import("/src/data/classwork.js")).getItem(id)).blueprint?.areas ?? [], id);
const box = (page, label) => dialog(page).getByLabel(label, { exact: true });

test("plan a blueprint: start from targets, type counts and weights, totals follow, it's remembered", async ({ page }) => {
  const ids = await openQuiz(page);
  await page.keyboard.press("b");
  await dialog(page).getByRole("button", { name: "Start from its 2 learning targets" }).click();
  await expect(box(page, "Content area 1")).toHaveValue("I can score and slip.");

  // Enter on the last row starts a new area, ready to type.
  await box(page, "Content area 2").press("Enter");
  await expect(box(page, "Content area 3")).toBeFocused();
  await page.keyboard.type("Studio safety");
  await page.keyboard.press("Tab");
  await box(page, "I can score and slip.: Remember / understand questions").fill("4");
  await box(page, "I can choose a glaze.: Apply questions").fill("3");
  await box(page, "Studio safety: Analyze / evaluate questions").fill("1");
  await box(page, "I can score and slip.: weight, percent").fill("50");
  await box(page, "I can choose a glaze.: weight, percent").fill("40");
  await expect(dialog(page).locator("tfoot td")).toContainText(["Add content area", "", "4", "3", "1", "8", "90%"]);
  await expect(dialog(page).getByRole("status")).toHaveText("10% of the weight left to give");
  await box(page, "Studio safety: weight, percent").fill("10");
  await expect(dialog(page).getByRole("status")).toHaveText("");

  // Link the typed area to a target.
  await dialog(page).getByRole("button", { name: /^Studio safety: no learning target linked/ }).click();
  const link = page.getByRole("dialog", { name: "Link a learning target" });
  await link.getByLabel("Studio safety").selectOption({ label: "I can choose a glaze." });
  await link.getByRole("button", { name: "Done" }).click();
  await expect(dialog(page).getByRole("button", { name: /^Studio safety: linked to I can choose a glaze/ })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(summary(page)).toContainText("3 content areas · 8 questions");
  const areas = await savedAreas(page, ids.quiz);
  expect(areas.map((a) => [a.name, a.weight, a.targetIds])).toEqual([
    ["I can score and slip.", 50, [ids.slip]],
    ["I can choose a glaze.", 40, [ids.glaze]],
    ["Studio safety", 10, [ids.glaze]],
  ]);
  await page.reload();
  await expect(summary(page)).toContainText("3 content areas · 8 questions");
});

test("deleting an area is one Undo step, separate from what was just typed", async ({ page }) => {
  const ids = await openQuiz(page);
  await page.keyboard.press("b");
  await dialog(page).getByRole("button", { name: /^Start from/ }).click();
  await box(page, "I can choose a glaze.: Apply questions").fill("3");
  await dialog(page).getByRole("button", { name: "Delete I can choose a glaze." }).click();
  await expect(box(page, "Content area 2")).toHaveCount(0);
  await dialog(page).getByRole("button", { name: "Done" }).click();
  await expect(summary(page)).toContainText("1 content area · 0 questions");
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press(undoKey);
  await expect(summary(page)).toContainText("2 content areas · 3 questions");
  expect((await savedAreas(page, ids.quiz))[1].counts.apply).toBe(3);
});

test("only quizzes have one; changing the type hides it and keeps it", async ({ page }) => {
  await openQuiz(page);
  await page.keyboard.press("b");
  await dialog(page).getByRole("button", { name: /^Start from/ }).click();
  await expect(box(page, "Content area 2")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(summary(page)).toContainText("2 content areas");
  await page.locator("#i-type").selectOption("lesson");
  await expect(summary(page)).toBeHidden();
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("b");
  await expect(status(page)).toContainText("Blueprints are for quizzes and tests.");
  await page.locator("#i-type").selectOption("quiz");
  await expect(summary(page)).toContainText("2 content areas");
});

test("rewriting or deleting a target updates the areas linked to it", async ({ page }) => {
  const ids = await openQuiz(page);
  await page.keyboard.press("b");
  await dialog(page).getByRole("button", { name: /^Start from/ }).click();
  await expect(box(page, "Content area 2")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(summary(page)).toContainText("2 content areas");
  const fresh = await page.evaluate(async ({ quiz, slip, glaze }) => {
    const w = await import("/src/data/classwork.js");
    const old = (await w.listTargets()).find((t) => t.id === slip);
    const units = (await w.listUnits()).map((u) => u.id);
    const t = await w.rewriteTarget(old, "I can join clay.", { unitIds: units, itemIds: [quiz] });
    await w.deleteTargetEverywhere(glaze);
    return t.id;
  }, ids);
  expect((await savedAreas(page, ids.quiz)).map((a) => a.targetIds)).toEqual([[fresh], []]);
});
