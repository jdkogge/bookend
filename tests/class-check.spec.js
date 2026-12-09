import { test, expect } from "@playwright/test";

// Thursday Dec 3, 2026. Class 3A (period 1) meets every day, 3 students.
// Its exit ticket today has two success criteria.
async function setup(page) {
  await page.clock.install({ time: new Date("2026-12-03T08:10:00") });
  await page.goto("/#/calendar");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const sch = await import("/src/data/schedule.js");
    const db = await import("/src/data/db.js");
    await sch.saveScheduleSettings({ kind: "regular", yearStart: "2026-08-24", yearEnd: "2027-06-10" });
    const p1 = await sch.savePeriod({ name: "Period 1", start: "08:00", end: "08:50" });
    const a = await c.saveClass({ name: "3A", grade: "3" });
    await sch.saveGroup({ name: "Everyday", slots: [{ periodId: p1.id, classId: a.id }] });
    await c.addStudents(a.id, ["Ana", "Ben", "Cara"]);
    const t1 = await w.saveTarget({ text: "I can roll an even coil." });
    const t2 = await w.saveTarget({ text: "I can join coils with slip." });
    const item = await w.createItem({ type: "exit-ticket", grade: "3" });
    await w.saveItem({ ...item, title: "Coil check", targetIds: [t1.id, t2.id] });
    await s.scheduleItem(item.id, [{ classId: a.id, date: "2026-12-03" }]);
    await db.setSetting("calendarView", "class");
  });
  await page.reload();
}

const checks = (page) => page.evaluate(async () => (await import("/src/data/class-checks.js")).listClassChecks());

test("class check: count hands for each criterion, saved on close, reopened to change, undone in one step", async ({ page }) => {
  await setup(page);
  const cv = page.locator(".class-view");
  await expect(cv.getByRole("heading", { level: 2 })).toHaveText("3A");

  // K opens it on the classwork with criteria; the first box has focus.
  await page.keyboard.press("k");
  const dialog = page.locator("dialog.class-check");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Exit ticket: Coil check");
  await expect(dialog).toContainText("I can roll an even coil.");
  await expect(dialog.getByRole("textbox", { name: "Got it: I can roll an even coil." })).toBeFocused();

  // Type, Tab across; Enter goes down a row; ↑ adds one; letters are ignored.
  await page.keyboard.type("2");
  await page.keyboard.press("Tab");
  await page.keyboard.type("1x");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("textbox", { name: "Almost: I can join coils with slip." })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(dialog.locator(".cc-total").first()).toHaveText("3 of 3");
  await expect(dialog.locator(".cc-total").nth(1)).toHaveText("2 of 3");

  // A criterion typed on the spot.
  await dialog.getByRole("textbox", { name: "Add a criterion" }).fill("Clean-up");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("textbox", { name: "Got it: Clean-up" })).toBeFocused();
  await page.keyboard.type("3");

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await checks(page)).length).toBe(1);
  const [saved] = await checks(page);
  expect(saved.date).toBe("2026-12-03");
  expect(saved.rows.map((r) => [r.text, r.got, r.almost, r.notYet])).toEqual([
    ["I can roll an even coil.", 2, 1, 0],
    ["I can join coils with slip.", 0, 2, 0],
    ["Clean-up", 3, 0, 0],
  ]);
  await expect(cv.locator(".cv-check")).toContainText("Class check: 3 criteria");

  // Reopening shows the counts; Done saves the change.
  await cv.getByRole("button", { name: /Change class check/ }).click();
  await expect(dialog.getByRole("textbox", { name: "Got it: I can roll an even coil." })).toHaveValue("2");
  await dialog.getByRole("textbox", { name: "Not yet: I can roll an even coil." }).fill("1");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect.poll(async () => (await checks(page))[0].rows[0].notYet).toBe(1);

  // Undo puts the first version back.
  await page.keyboard.press("Meta+z");
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await checks(page))[0]?.rows[0].notYet).toBe(0);
});

test("class check: outside the Class view the key says where to go; nothing planned still gets one row", async ({ page }) => {
  await setup(page);
  await expect(page.locator(".class-view h2")).toHaveText("3A");
  await page.keyboard.press("v"); // Class → Week
  await expect(page.locator(".cal-week")).toBeVisible();
  await page.keyboard.press("k");
  await expect(page.locator(".toolbar-status")).toContainText("Class checks start from the Class view");

  // A day with nothing planned: one "Today's lesson" row; closing empty keeps nothing.
  for (const next of [".cal-month", ".itinerary", ".class-view"]) {
    await page.keyboard.press("v");
    await expect(page.locator(next)).toBeVisible();
  }
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.locator(".class-view")).toContainText("Nothing planned");
  await page.keyboard.press("k");
  const dialog = page.locator("dialog.class-check");
  await expect(dialog).toContainText("No classwork planned");
  await expect(dialog.getByRole("textbox", { name: "Got it: Today’s lesson" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(await checks(page)).toEqual([]);
});

test("deleting the classwork deletes its class checks in the same step", async ({ page }) => {
  await setup(page);
  await page.evaluate(async () => {
    const cc = await import("/src/data/class-checks.js");
    const w = await import("/src/data/classwork.js");
    const item = (await w.listAllItems())[0];
    await cc.saveClassCheck({ classId: "x", date: "2026-12-03", itemId: item.id, rows: [{ text: "A", got: 1 }] });
    await w.deleteItems([item.id]);
  });
  expect(await checks(page)).toEqual([]);
});
