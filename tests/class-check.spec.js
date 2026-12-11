import { test, expect } from "@playwright/test";

// Thursday Dec 3, 2026. Class 3A (period 1) meets every day, 3 students.
// The folder "Coil pots" runs one day, today. Its Learning goals: standard
// s1 with one objective holding "join", then "roll" (not under an
// objective), so the tree shows join first. Friday has no folder, and its
// script has a line about a class check.
async function setup(page) {
  await page.clock.install({ time: new Date("2026-12-03T08:10:00") });
  await page.goto("/#/calendar");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const sch = await import("/src/data/schedule.js");
    const sc = await import("/src/data/scripts.js");
    await sch.saveScheduleSettings({ kind: "regular", yearStart: "2026-08-24", yearEnd: "2027-06-10" });
    const p1 = await sch.savePeriod({ name: "Period 1", start: "08:00", end: "08:50" });
    const a = await c.saveClass({ name: "3A", grade: "3" });
    await sch.saveGroup({ name: "Everyday", slots: [{ periodId: p1.id, classId: a.id }] });
    await c.addStudents(a.id, ["Ana", "Ben", "Cara"]);
    const roll = await w.saveTarget({ text: "I can roll an even coil." });
    const join = await w.saveTarget({ text: "I can join coils with slip." });
    const u = await w.createUnit({ grade: "3" });
    await w.saveUnit({
      ...u,
      title: "Coil pots",
      standardIds: ["s1"],
      targetIds: [roll.id, join.id],
      objectives: [{ id: "o1", text: "Build a coil pot", standardIds: ["s1"], targetIds: [join.id] }],
    });
    const item = await w.createItem({ unitId: u.id, startDay: 1, days: 1, type: "lesson" });
    await w.saveItem({ ...item, title: "Coils" });
    await s.scheduleUnit(u.id, [{ classId: a.id, date: "2026-12-03" }]);
    const fri = sc.newScript(a.id, "2026-12-04", []);
    await sc.saveScript({ ...fri, sections: [sc.newSection("Class", [sc.newStep(5, [sc.newLine("do", "Class check on coils")])])] });
  });
  await page.goto("/#/teach");
  await expect(page.locator(".t-head")).toContainText("3A");
}

const checks = (page) => page.evaluate(async () => (await import("/src/data/class-checks.js")).listClassChecks());
const unitId = (page) => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listUnits())[0].id);

test("class check: one per folder, a row for each of its targets in tree order, saved on close, reopened, undone in one step", async ({ page }) => {
  await setup(page);
  await page.keyboard.press("k");
  const dialog = page.locator("dialog.class-check");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".cc-head")).toContainText("Coil pots");
  await expect(dialog.locator(".cc-text")).toHaveText(["I can join coils with slip.", "I can roll an even coil."]);
  await expect(dialog.getByRole("textbox", { name: "Add a criterion" })).toHaveCount(0);
  await expect(dialog.getByRole("textbox", { name: "Got it: I can join coils with slip." })).toBeFocused();

  // Type, Tab across; Enter goes down a row; ↑ adds one; letters are ignored.
  await page.keyboard.type("2");
  await page.keyboard.press("Tab");
  await page.keyboard.type("1x");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("textbox", { name: "Almost: I can roll an even coil." })).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(dialog.locator(".cc-total").first()).toHaveText("3 of 3");
  await expect(dialog.locator(".cc-total").nth(1)).toHaveText("2 of 3");

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await checks(page)).length).toBe(1);
  const [saved] = await checks(page);
  expect(saved.date).toBe("2026-12-03");
  expect(saved.unitId).toBe(await unitId(page));
  expect(saved.rows.map((r) => [r.text, r.got, r.almost, r.notYet])).toEqual([
    ["I can join coils with slip.", 2, 1, 0],
    ["I can roll an even coil.", 0, 2, 0],
  ]);

  // Reopening (K again) shows the counts; Done saves the change.
  await page.keyboard.press("k");
  await expect(dialog.getByRole("textbox", { name: "Got it: I can join coils with slip." })).toHaveValue("2");
  await dialog.getByRole("textbox", { name: "Not yet: I can join coils with slip." }).fill("1");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect.poll(async () => (await checks(page))[0].rows[0].notYet).toBe(1);

  // Undo puts the first version back.
  await page.keyboard.press("Meta+z");
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await checks(page))[0]?.rows[0].notYet).toBe(0);
});

test("class check: a day with no folder has none (no button, K says why)", async ({ page }) => {
  await setup(page);
  // Friday has no folder.
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.locator(".t-head")).toContainText("Fri, Dec 4");
  await expect(page.locator(".line", { hasText: "Class check on coils" })).toBeVisible();
  await expect(page.locator(".line").getByRole("button", { name: "Class check…" })).toHaveCount(0);
  await page.keyboard.press("k");
  await expect(page.locator("dialog.class-check")).toHaveCount(0);
  await expect(page.locator(".toolbar-status")).toContainText("No folder is running for 3A");
});

test("class check: a folder with no targets says where to add them", async ({ page }) => {
  await setup(page);
  await page.evaluate(async () => {
    const w = await import("/src/data/classwork.js");
    const [u] = await w.listUnits();
    await w.saveUnit({ ...u, targetIds: [], objectives: [] });
  });
  await page.reload();
  await expect(page.locator(".t-head")).toContainText("3A");
  await page.keyboard.press("k");
  await expect(page.locator("dialog.class-check")).toHaveCount(0);
  await expect(page.locator(".toolbar-status")).toContainText("Coil pots has no learning targets yet");
});

test("class check: two folders running, a button switches; both saved in one step", async ({ page }) => {
  await setup(page);
  await page.evaluate(async () => {
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const c = await import("/src/data/classes.js");
    const [a] = await c.listClasses();
    const t = await w.saveTarget({ text: "I can glaze evenly." });
    const u = await w.createUnit({ grade: "3" });
    await w.saveUnit({ ...u, title: "Glazing", targetIds: [t.id] });
    const item = await w.createItem({ unitId: u.id, startDay: 1, days: 1, type: "lesson" });
    await w.saveItem({ ...item, title: "Glaze" });
    await s.scheduleUnit(u.id, [{ classId: a.id, date: "2026-12-03" }]);
  });
  await page.reload();
  await expect(page.locator(".t-head")).toContainText("3A");
  await page.keyboard.press("k");
  const dialog = page.locator("dialog.class-check");
  // It opens on the folder the day's script belongs to (either one here).
  await expect(dialog.locator(".cc-folder[aria-pressed='true']")).toHaveCount(1);
  await dialog.getByRole("button", { name: "Coil pots" }).click();
  await expect(dialog.getByRole("button", { name: "Coil pots" })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByRole("textbox", { name: "Got it: I can join coils with slip." })).toBeFocused();
  await page.keyboard.type("1");
  await dialog.getByRole("button", { name: "Glazing" }).click();
  await expect(dialog.locator(".cc-text")).toHaveText(["I can glaze evenly."]);
  await expect(dialog.getByRole("textbox", { name: "Got it: I can glaze evenly." })).toBeFocused();
  await page.keyboard.type("3");
  // Back to the first: its count is still there.
  await dialog.getByRole("button", { name: "Coil pots" }).click();
  await expect(dialog.getByRole("textbox", { name: "Got it: I can join coils with slip." })).toHaveValue("1");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await checks(page)).length).toBe(2);
  // One Undo takes both away.
  await page.keyboard.press("Meta+z");
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await checks(page)).length).toBe(0);
});

test("deleting a folder deletes its class checks; deleting classwork deletes older checks on it", async ({ page }) => {
  await setup(page);
  await page.evaluate(async () => {
    const cc = await import("/src/data/class-checks.js");
    const w = await import("/src/data/classwork.js");
    const [u] = await w.listUnits();
    const loose = await w.createItem({ type: "exit-ticket", grade: "3" });
    await cc.saveClassCheck({ classId: "x", date: "2026-12-03", unitId: u.id, rows: [{ text: "A", got: 1 }] });
    await cc.saveClassCheck({ classId: "x", date: "2026-12-02", itemId: loose.id, rows: [{ text: "B", got: 1 }] });
    await w.deleteUnits([u.id]);
    await w.deleteItems([loose.id]);
  });
  expect(await checks(page)).toEqual([]);
});
