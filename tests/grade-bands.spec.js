import { test, expect } from "@playwright/test";

const status = (page) => page.locator(".toolbar-status");

test("Setup → Grade bands: add, name, set grades (no overlaps), delete", async ({ page }) => {
  await page.goto("/#/settings/grade-bands");
  const section = page.locator("#grade-bands");
  await expect(section).toContainText("No grade bands yet.");

  await section.getByRole("button", { name: "+ Add grade band" }).click();
  await expect(section.getByLabel("Grade band 1 name")).toBeFocused();
  await page.keyboard.type("Primary");
  await page.keyboard.press("Enter");
  await section.getByLabel("Primary: last grade").selectOption({ label: "2nd grade" });

  // The next band starts after Primary and can't reach back into it.
  await section.getByRole("button", { name: "+ Add grade band" }).click();
  await expect(section.getByLabel("Grade band 2 name")).toBeFocused();
  await page.keyboard.type("Middle school");
  await page.keyboard.press("Enter");
  const first = section.getByLabel("Middle school: first grade");
  await expect(first).toHaveValue("3");
  await expect(first.locator("option", { hasText: "1st grade" })).toHaveCount(0);
  await first.selectOption({ label: "6th grade" });
  await section.getByLabel("Middle school: last grade").selectOption({ label: "8th grade" });
  await expect(section.getByLabel("Middle school: last grade").locator("option")).toHaveText(["6th grade", "7th grade", "8th grade", "9th grade", "10th grade", "11th grade", "12th grade"]);

  // Primary can't grow past 2nd any more than to 5th (6th belongs to Middle school).
  await expect(section.getByLabel("Primary: last grade").locator("option").last()).toHaveText("5th grade");

  await page.reload();
  await expect(section.getByLabel("Grade band 2 name")).toHaveValue("Middle school");
  await expect(section.getByLabel("Middle school: last grade")).toHaveValue("8");

  await section.getByRole("button", { name: "Delete Primary" }).click();
  await expect(status(page)).toContainText("Deleted the grade band “Primary”.");
  await expect(section.getByLabel("Grade band 1 name")).toHaveValue("Middle school");
});

test("picking a grade band in a unit's grade level fills in its grades and hides the To box", async ({ page }) => {
  await page.goto("/#/classwork");
  await page.evaluate(async () => {
    const b = await import("/src/data/grade-bands.js");
    const band = await b.addBand();
    await b.updateBand(band.id, { name: "Middle school", from: "6", to: "8" });
  });
  await page.reload();
  await expect(page.locator('[data-path="classwork"]').first()).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("n");
  await expect(page.getByLabel("Title")).toBeFocused();
  await page.keyboard.type("Do-nows");
  await page.getByLabel("Title").blur();
  const grade = page.getByLabel("Grade level");
  const to = page.getByLabel(/^To grade/);
  await grade.selectOption({ label: "Middle school (6th–8th grade)" });
  await expect(grade.locator("option:checked")).toHaveText("Middle school (6th–8th grade)");
  await expect(to).toBeHidden();
  // Wait for the autosave before reloading.
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listUnits())[0]?.gradeTo)).toBe("8");
  await page.reload();
  await expect(grade.locator("option:checked")).toHaveText("Middle school (6th–8th grade)");
  await expect(to).toBeHidden();
  const saved = await page.evaluate(async () => (await (await import("/src/data/classwork.js")).listUnits())[0]);
  expect([saved.grade, saved.gradeTo]).toEqual(["6", "8"]);

  // A single grade brings the To box back, starting on just that grade.
  await grade.selectOption({ label: "7th grade" });
  await expect(to).toBeVisible();
  await expect(to).toHaveValue("");
  // Choosing exactly a band's grades shows the band.
  await grade.selectOption({ label: "6th grade" });
  await to.selectOption({ label: "8th grade" });
  await expect(grade.locator("option:checked")).toHaveText("Middle school (6th–8th grade)");
  await expect(to).toBeHidden();
});

test("the new-unit guide offers grade bands too", async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem("guidesOff"));
  await page.goto("/#/classwork");
  await page.evaluate(async () => {
    const b = await import("/src/data/grade-bands.js");
    const band = await b.addBand();
    await b.updateBand(band.id, { name: "Primary", from: "K", to: "2" });
  });
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Library and folders" })).toBeVisible();
  await page.keyboard.press("n");
  const wizard = page.locator("dialog.wizard");
  await wizard.getByLabel(/Grade level/).selectOption({ label: "Primary (K–2nd grade)" });
  await expect(wizard.getByLabel(/^To grade/)).toBeHidden();
});

test("the Classes list groups classes under their grade band; other grades stay on their own", async ({ page }) => {
  await page.goto("/#/classes");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const b = await import("/src/data/grade-bands.js");
    for (const [name, grade] of [["Room K", "K"], ["Room 6", "6"], ["Room 7", "7"], ["Room 9", "9"]]) await c.saveClass({ name, grade, room: "" });
    const band = await b.addBand();
    await b.updateBand(band.id, { name: "Middle school", from: "6", to: "8" });
  });
  await page.reload();
  const left = page.getByRole("complementary", { name: "Classes" });
  await expect(left.getByRole("heading", { level: 3 })).toHaveText(["Kindergarten", "Middle school · 6–8", "9th grade"]);
  await expect(left.getByRole("heading", { level: 4 })).toHaveText(["6th grade", "7th grade"]);
  await expect(left.locator(".list-item")).toHaveText(["Room K", "Room 6", "Room 7", "Room 9"]);
});
