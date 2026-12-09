import { test, expect } from "@playwright/test";

// A shortcut that can't do anything yet says why, in the toolbar row.
const box = (page) => page.locator(".toolbar-status");

test("shortcuts that can't work yet say why, ", async ({ page }) => {
  await page.goto("/#/classes");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const k = await c.saveClass({ name: "Test Class 01", grade: "3" });
    await c.setCurrentClassId(k.id);
  });
  await page.reload();
  await expect(page.getByRole("region", { name: "Jobs" })).toContainText("No jobs yet");

  // J with no jobs.
  await page.keyboard.press("j");
  await expect(box(page)).toHaveText("No jobs yet. Add them in Setup → Jobs.");

  // ↓ with no students.
  await page.keyboard.press("ArrowDown");
  await expect(box(page)).toHaveText("No students in this class yet. Press A to add them.");

  // Grades with nothing to grade.
  await page.keyboard.press("g");
  await page.keyboard.press("3");
  await expect(box(page)).toContainText("Nothing to grade yet.");

  // Plans: I with no unit open.
  await page.keyboard.press("p");
  await page.keyboard.press("i");
  await expect(box(page)).toContainText("Open a folder first");
});
