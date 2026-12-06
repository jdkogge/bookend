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

test("picking a grade band in a unit's grade level fills in its grades", async ({ page }) => {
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
  await page.getByLabel("Grade level").selectOption({ label: "Middle school (6th–8th grade)" });
  await expect(page.getByLabel("Grade level")).toHaveValue("6");
  await expect(page.getByLabel(/^To grade/)).toHaveValue("8");
  await page.reload();
  await expect(page.getByLabel(/^To grade/)).toHaveValue("8");
});
