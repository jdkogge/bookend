import { test, expect } from "@playwright/test";
import path from "node:path";
const SETUP = path.join(import.meta.dirname, "fixtures", "sample-setup.json");
// Regression: switching units while a scheduled unit's item was open crashed
// ("null is not an object (evaluating 'item.id')").
test("switching units while classwork is open doesn't crash", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.clock.install({ time: new Date("2026-12-01T09:00:00") });
  await page.goto("/#/settings");
  await page.locator('#backup input[type="file"]').setInputFiles(SETUP);
  await page.getByRole("button", { name: "Add setup" }).click();
  await expect(page.getByText(/Added 12 classes/)).toBeVisible();
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const sg = await import("/src/data/scheduling.js");
    const cl = await import("/src/data/classes.js");
    const k = (await cl.listClasses()).find((x) => x.name === "Test Class 06");
    for (const name of ["Alpha", "Beta"]) {
      const u = await c.createUnit({ grade: "5" });
      await c.saveUnit({ ...u, title: name });
      const b = await c.createItem({ unitId: u.id, type: "project-work", startDay: 1, days: 3 });
      await c.saveItem({ ...b, title: name + " work" });
      await sg.scheduleUnit(u.id, [{ classId: k.id, date: "2026-11-30" }]);
    }
  });
  await page.goto("/#/classwork");
  const path = page.getByRole("navigation", { name: "Where you are in Plans" });
  await page.getByRole("button", { name: /^Alpha, 5th grade/ }).click(); // its cover
  await expect(path).toHaveText("All folders ▸ Alpha");
  await page.keyboard.press("Enter"); // open the folder
  await page.getByRole("group", { name: "Timeline" }).getByRole("button", { name: /^Alpha work,/ }).click();
  await expect(page.locator("#i-title")).toHaveValue("Alpha work");
  // Straight to the shelf and on to the other folder.
  await path.getByRole("button", { name: "All folders" }).click();
  await page.getByRole("button", { name: /^Beta, 5th grade/ }).click();
  await expect(path).toHaveText("All folders ▸ Beta");
  await page.waitForTimeout(800);
  expect(errors).toEqual([]);
});
