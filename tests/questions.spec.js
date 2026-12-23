import { test, expect } from "@playwright/test";
import { openPage } from "./helpers.js";

// A quiz with a blueprint (Glazing: 2 Apply questions), selected in Plans.
async function openQuiz(page) {
  await openPage(page, "classwork");
  const id = await page.evaluate(async () => {
    const w = await import("/src/data/classwork.js");
    const { setSetting } = await import("/src/data/db.js");
    const unit = await w.createUnit({ grade: "3" });
    await w.saveUnit({ ...unit, title: "Pots" });
    const quiz = await w.createItem({ unitId: unit.id, type: "quiz", title: "Clay quiz" });
    await w.saveItem({ ...quiz, blueprint: { areas: [{ id: "a1", name: "Glazing", targetIds: [], counts: { apply: 2 } }] } });
    await setSetting("classworkSelection", { unitId: unit.id, itemId: quiz.id, level: "open" });
    return quiz.id;
  });
  await page.reload();
  await expect(summary(page)).toContainText("None yet");
  return id;
}
const summary = (page) => page.locator(".questions-box");
const dialog = (page) => page.getByRole("dialog", { name: /^Questions/ });
const saved = (page, id) => page.evaluate(async (id) => (await (await import("/src/data/classwork.js")).getItem(id)).questions ?? [], id);

test("write questions: start one from the blueprint, choices, kinds, points; it's remembered", async ({ page }) => {
  const id = await openQuiz(page);
  await page.keyboard.press("q");
  await expect(dialog(page).getByRole("button", { name: /Glazing · Apply\s*0 of 2/ })).toBeVisible();
  await dialog(page).getByRole("button", { name: /Glazing · Apply/ }).click();
  await page.keyboard.type("Which glaze is safe for a mug?");
  await dialog(page).getByLabel("Choice A", { exact: true }).fill("Underglaze only");
  await page.keyboard.press("Enter");
  await expect(dialog(page).getByLabel("Choice B", { exact: true })).toBeFocused();
  await page.keyboard.type("Food-safe gloss");
  await expect(dialog(page).getByRole("status")).toHaveText(/No right answer marked/);
  await dialog(page).getByRole("button", { name: "Choice B is right" }).click();
  await expect(dialog(page).getByRole("status")).toHaveText("");
  await dialog(page).getByLabel("Question 1: points").fill("2");
  await expect(dialog(page).getByRole("button", { name: /Glazing · Apply\s*1 of 2/ })).toBeVisible();

  await dialog(page).getByRole("button", { name: "+ Add question" }).first().click();
  await dialog(page).getByLabel("Question 2: kind").selectOption("blank");
  await dialog(page).getByLabel("Question 2", { exact: true }).fill("Clay shrinks as it [dries].");
  await expect(dialog(page).locator(".question-key")).toHaveText("Answer: dries");
  await expect(page.locator(".questions-totals")).toHaveText("2 questions · 3 points");

  await page.keyboard.press("Escape");
  await expect(summary(page)).toContainText("2 questions · 3 points");
  const qs = await saved(page, id);
  expect(qs.map((q) => [q.kind, q.text, q.points, q.areaId, q.level])).toEqual([
    ["choice", "Which glaze is safe for a mug?", 2, "a1", "apply"],
    ["blank", "Clay shrinks as it [dries].", 1, null, null],
  ]);
  expect(qs[0].choices.filter((c) => c.text).map((c) => [c.text, c.right])).toEqual([["Underglaze only", false], ["Food-safe gloss", true]]);
});
