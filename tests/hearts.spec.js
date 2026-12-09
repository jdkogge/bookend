import { test, expect } from "@playwright/test";

const roster = (page) => page.getByRole("list", { name: "Roster" }).getByRole("button");
const heartBar = (page) => page.locator(".heart-bar");

async function classOfFour(page) {
  await page.clock.install({ time: new Date("2026-12-03T09:00:00") }); // a Thursday
  await page.goto("/#/classes");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const k = await c.saveClass({ name: "3A", grade: "3" });
    await c.setCurrentClassId(k.id);
    await c.addStudents(k.id, ["Ana", "Ben", "Cara", "Dev"]);
  });
  await expect(roster(page)).toHaveCount(4);
}

const panel = (page) => page.getByRole("complementary", { name: "Student" });

test("give stars to a selected group, take one back", async ({ page }) => {
  await classOfFour(page);
  await roster(page).nth(0).click();
  await roster(page).nth(2).click({ modifiers: ["Shift"] });
  await panel(page).getByRole("button", { name: "+ ★ for 3" }).click();
  await panel(page).getByRole("button", { name: "+ ★ for 3" }).click();
  await expect(roster(page)).toHaveText([/Ana\s*★ 2/, /Ben\s*★ 2/, /Cara\s*★ 2/, /^Dev$/]);
  await roster(page).nth(1).click();
  await panel(page).getByRole("button", { name: "Take back a star" }).click();
  await expect(roster(page).nth(1)).toHaveText(/Ben\s*★ 1/);
  await expect(page.getByRole("complementary", { name: "Student" })).toContainText("★ 1");
  // One Undo step per press.
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect(roster(page).nth(1)).toHaveText(/Ben\s*★ 2/);
});

test("class stars have their own counter and count for every student", async ({ page }) => {
  await classOfFour(page);
  await heartBar(page).getByRole("button", { name: "Give the class a star" }).click();
  await heartBar(page).getByRole("button", { name: "Give the class a star" }).click();
  await heartBar(page).getByRole("button", { name: "Take back a class star" }).click();
  await expect(heartBar(page)).toContainText("Class ★ 1");
  await expect(roster(page)).toHaveText([/Ana\s*★ 1/, /Ben\s*★ 1/, /Cara\s*★ 1/, /Dev\s*★ 1/]);
  await roster(page).nth(0).click();
  await expect(panel(page)).toContainText("1 from class stars");
});

test("the old star shortcut is gone: H does nothing", async ({ page }) => {
  await classOfFour(page);
  await expect(page.locator('[data-path="classes"]').first()).toHaveAttribute("aria-current", "page");
  await roster(page).nth(0).click();
  await page.keyboard.press("h");
  await expect(roster(page).nth(0)).toHaveText("Ana");
  await expect(heartBar(page)).toContainText("Class ★ 0");
});

test("stars are dated: the period menu counts only that period", async ({ page }) => {
  await classOfFour(page);
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const m = await import("/src/data/merits.js");
    const [k] = await c.listClasses();
    const [ana] = await c.listStudents(k.id);
    await m.addMerits(k.id, [ana.id], 1, "2026-11-24"); // last week
    await m.addMerits(k.id, [ana.id], 1, "2026-12-01"); // this week
  });
  await heartBar(page).getByLabel("Count stars for").selectOption({ label: "This week" });
  await expect(roster(page).nth(0)).toHaveText(/Ana\s*★ 1/);
  await heartBar(page).getByLabel("Count stars for").selectOption({ label: "All time" });
  await expect(roster(page).nth(0)).toHaveText(/Ana\s*★ 2/);
  await page.reload(); // the choice is remembered
  await expect(roster(page).nth(0)).toHaveText(/Ana\s*★ 2/);
});

test("star summary lists each student and the class, for copying or printing", async ({ page }) => {
  await classOfFour(page);
  await roster(page).nth(0).click();
  await panel(page).getByRole("button", { name: "Give a star" }).click();
  await heartBar(page).getByRole("button", { name: "Give the class a star" }).click();
  await heartBar(page).getByRole("button", { name: "Star summary…" }).click();
  const dialog = page.getByRole("dialog", { name: "Star summary: 3A" });
  const rows = dialog.locator("tbody tr");
  // Each student's count includes the class star.
  await expect(rows).toHaveText([/Ana\s*2/, /Ben\s*1/, /Cara\s*1/, /Dev\s*1/, /Class stars.*\s*1/]);
  await dialog.getByRole("button", { name: "Copy" }).click();
  await expect(dialog.getByRole("status")).toContainText(/Copied|press ⌘ ?C/);
});

test("checkboxes and radio buttons are drawn by the app, not the browser", async ({ page }) => {
  await page.goto("/#/settings");
  const box = page.locator('input[type="checkbox"]').first();
  await expect(box).toBeAttached();
  const look = await box.evaluate((el) => getComputedStyle(el).appearance);
  expect(look).toBe("none");
});

test("renaming a student: label, a full-width field, and buttons", async ({ page }) => {
  await classOfFour(page);
  await roster(page).nth(0).click();
  await panel(page).getByRole("button", { name: "Rename" }).click();
  const field = panel(page).getByLabel("Name");
  await expect(field).toBeFocused();
  await field.fill("Ana B.");
  await panel(page).getByRole("button", { name: "Save" }).click();
  await expect(roster(page).nth(0)).toHaveText("Ana B.");
});
