import { test, expect } from "@playwright/test";
import { openGoals, undoKey } from "./helpers.js";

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
    const st = await import("/src/data/standards.js");
    await st.saveStandard({ id: "s1", code: "VA:Cr1.1.3", text: "Make art with care.", grades: ["3"] });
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

// Two checks on the folder (Dec 1 and today), plus an older one on its
// classwork (before checks covered the folder), which still counts.
async function saveSomeChecks(page) {
  await page.evaluate(async () => {
    const cc = await import("/src/data/class-checks.js");
    const w = await import("/src/data/classwork.js");
    const c = await import("/src/data/classes.js");
    const [a] = await c.listClasses();
    const [u] = await w.listUnits();
    const roll = "I can roll an even coil.";
    const join = "I can join coils with slip.";
    const targets = await (await import("/src/data/db.js")).getAll("targets");
    const id = (text) => targets.find((t) => t.text === text).id;
    const item = (await w.listAllItems()).find((i) => i.unitId === u.id);
    await cc.saveClassCheck({ classId: a.id, date: "2026-11-30", itemId: item.id, rows: [{ targetId: id(roll), text: roll, got: 1, almost: 1, notYet: 2 }] });
    await cc.saveClassCheck({ classId: a.id, date: "2026-12-01", unitId: u.id, rows: [{ targetId: id(join), text: join, got: 1, almost: 2, notYet: 0 }, { targetId: id(roll), text: roll, got: 2, almost: 1, notYet: 1 }] });
    await cc.saveClassCheck({ classId: a.id, date: "2026-12-03", unitId: u.id, rows: [{ targetId: id(join), text: join, got: 3, almost: 0, notYet: 0 }] });
  });
}

test("Data → Class overview: the folder's targets by check date, Got it % in each cell", async ({ page }) => {
  await setup(page);
  await saveSomeChecks(page);
  await page.goto("/#/data");
  const box = page.getByRole("region", { name: "Class checks by folder" });
  await expect(box).toContainText("Coil pots");
  const table = box.getByRole("table", { name: "Class checks: Coil pots" });
  await expect(table.locator("thead th")).toHaveText(["Learning target", "Nov 30", "Dec 1", "Dec 3"]);
  await expect(table.locator("tbody tr").nth(0)).toHaveText(/I can join coils with slip.\s*–\s*33%\s*100%/);
  await expect(table.locator("tbody tr").nth(1)).toHaveText(/I can roll an even coil.\s*25%\s*50%\s*–/);
  await expect(table.locator("td.data-check-low")).toHaveCount(2); // 33% and 25%
  // The Assignment view no longer has a class check section.
  await expect(page.getByRole("region", { name: "Class check", exact: true })).toHaveCount(0);
});

test("Plans: the folder's cover shows each target's newest Got it %", async ({ page }) => {
  await setup(page);
  await saveSomeChecks(page);
  await page.goto("/#/classwork");
  await page.locator(".units-list .list-row", { hasText: /^Coil pots/ }).click();
  await expect(page.locator(".plans-cover")).toBeVisible();
  await openGoals(page);
  const gots = page.locator(".goals-target .goals-got");
  await expect(gots).toHaveCount(2);
  // Tree order: join (under the objective), then roll.
  await expect(gots.nth(0)).toHaveText("Got it 100% · Dec 3");
  await expect(gots.nth(1)).toHaveText("Got it 50% · Dec 1");
  await expect(gots.nth(0)).toHaveAttribute("title", /last class check: 3A, Dec 3/);
});

test("class checks on the timeline: plan, move, take off, Undo; Teach shows it that day; the mark fills in as classes take it", async ({ page }) => {
  await setup(page);
  // The folder runs three days, in a second class too.
  await page.evaluate(async () => {
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const c = await import("/src/data/classes.js");
    const { setSetting } = await import("/src/data/db.js");
    const [u] = await w.listUnits();
    const [item] = await w.listItems(u.id);
    await w.saveItem({ ...item, days: 3 });
    const b = await c.saveClass({ name: "3B", grade: "3" });
    await s.scheduleUnit(u.id, [{ classId: b.id, date: "2026-12-03" }]);
    await setSetting("classworkSelection", { unitId: u.id, level: "open" });
  });
  const days = () => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listUnits())[0].checkDays ?? []);
  const timeline = page.getByRole("group", { name: "Timeline" });
  const mark = (day) => timeline.getByRole("button", { name: new RegExp(`^Class check, day ${day}:`) });
  const status = page.locator(".toolbar-status");
  await page.goto("/#/classwork");
  await expect(timeline).toBeVisible();

  // Click an empty day; → moves it; past the last day says why not.
  await timeline.getByRole("button", { name: "Plan a class check on day 2" }).click();
  await expect(mark(2)).toBeFocused();
  await expect(page.locator("#right-panel-body").getByRole("link", { name: "Teach" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(mark(3)).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(status).toContainText("ends on day 3");
  await expect.poll(days).toEqual([3]);

  // On day 1, it can't go earlier.
  await page.keyboard.press("Escape");
  await expect(mark(3)).toHaveAttribute("aria-pressed", "false");
  await timeline.getByRole("button", { name: "Plan a class check on day 1" }).click();
  await expect.poll(days).toEqual([1, 3]);
  await page.keyboard.press("ArrowLeft");
  await expect(status).toContainText("Already on day 1");

  // ⌫ takes one off; Undo brings it back.
  await mark(3).click();
  await page.keyboard.press("Backspace");
  await expect.poll(days).toEqual([1]);
  await page.keyboard.press(undoKey);
  await expect.poll(days).toEqual([1, 3]);
  await expect(mark(1)).toHaveAccessibleName(/planned, not taken yet/);

  // Teach on day 1: planned, then taken.
  await page.goto("/#/teach");
  const line = page.locator(".t-check");
  await expect(line).toContainText("Class check planned today");
  await line.getByRole("button", { name: /^Class check…/ }).click();
  await page.keyboard.type("3");
  await page.keyboard.press("Escape");
  await expect(line).toContainText("Class check taken · 3 hands");
  await expect(line.getByRole("button", { name: /^Change class check…/ })).toBeVisible();

  // One class of two: half filled. It stays put, and off the plan keeps its counts.
  await page.goto("/#/classwork");
  await expect(mark(1)).toHaveAccessibleName(/planned, taken in 3A; not yet in 3B/);
  await expect(mark(1).locator(".check-dot")).toHaveClass(/is-some/);
  await mark(1).click();
  await page.keyboard.press("ArrowRight");
  await expect(status).toContainText("already counted");
  await page.keyboard.press("Backspace");
  await expect(mark(1)).toHaveAccessibleName(/not planned, taken in 3A/);
  await expect.poll(days).toEqual([3]);
  expect(await checks(page)).toHaveLength(1);

  // Student view shows the agenda, not the check line.
  await page.goto("/#/teach");
  await expect(line).toBeVisible();
  await page.keyboard.press("Shift+X");
  await expect(page.locator(".t-agenda")).toBeVisible();
  await expect(line).toHaveCount(0);
});
