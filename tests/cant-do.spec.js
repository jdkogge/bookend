import { test, expect } from "@playwright/test";

// A shortcut that can't do anything yet says why, in a box near the top.
const box = (page) => page.locator(".cant-do");

test("shortcuts that can't work yet say why, and the message goes away", async ({ page }) => {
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
  await expect(box(page)).toBeVisible();
  await expect(box(page)).toHaveText("No jobs yet. Add them in Setup → Jobs.");
  // Screen readers hear it from the status area.
  await expect(page.locator(".toolbar-status")).toHaveText("No jobs yet. Add them in Setup → Jobs.");
  // The next key clears it.
  await page.keyboard.press("Shift");
  await expect(box(page)).toBeHidden();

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
  await expect(box(page)).toContainText("Open a unit first");
});
