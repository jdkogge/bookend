import { test, expect } from "@playwright/test";

const box = (page) => page.getByRole("region", { name: "Jobs" });

async function setup(page) {
  await page.clock.install({ time: new Date("2026-12-03T09:00:00") });
  await page.goto("/#/classes");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const k = await c.saveClass({ name: "3A", grade: "3" });
    await c.addStudents(k.id, ["Ana", "Ben", "Cara", "Dev"]);
    await c.setCurrentClassId(k.id);
  });
}

test("jobs are added in Settings and rotate weekly through the roster", async ({ page }) => {
  await setup(page);
  await page.goto("/#/settings/jobs");
  const section = page.locator("#jobs");
  await section.getByRole("button", { name: "+ Add job" }).click();
  await expect(section.getByLabel("Job 1 name")).toBeFocused();
  await page.keyboard.type("Materials");
  await page.keyboard.press("Enter");
  await section.getByRole("button", { name: "+ Add job" }).click();
  await expect(section.getByLabel("Job 2 name")).toBeFocused();
  await page.keyboard.type("Cleanup");
  await page.keyboard.press("Enter");
  await section.getByLabel("Cleanup: students").selectOption("2");

  await page.goto("/#/classes");
  await expect(box(page)).toContainText("This week Nov 30");
  await expect(box(page)).toContainText("automatic");
  const names = async () => (await box(page).locator("dd").allTextContents()).join(", ").split(", ");
  const week1 = await names();
  expect(week1).toHaveLength(3);
  await box(page).getByRole("button", { name: "Next week" }).click();
  await expect(box(page)).toContainText("Week of Dec 7");
  const week2 = await names();
  // Next week starts where this week left off: the 4th student goes first.
  expect(new Set([...week1, ...week2]).size).toBe(4);
});

test("a week changed by hand stays; Back to automatic undoes it", async ({ page }) => {
  await setup(page);
  await page.evaluate(async () => {
    const j = await import("/src/data/jobs.js");
    await j.addJob("Materials");
  });
  await page.reload();
  await expect(box(page)).toContainText("Materials");
  await page.keyboard.press("j");
  const dialog = page.getByRole("dialog", { name: /^Jobs/ });
  await dialog.getByLabel("Materials").selectOption({ label: "Dev" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(box(page)).toContainText("set by hand");
  await expect(box(page).locator("dd")).toHaveText("Dev");
  await box(page).getByRole("button", { name: "Back to automatic" }).click();
  await expect(box(page)).toContainText("automatic");
});
