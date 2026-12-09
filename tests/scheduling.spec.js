import { test, expect } from "@playwright/test";
import path from "node:path";

const SETUP = path.join(import.meta.dirname, "fixtures", "sample-setup.json");
const details = (page) => page.getByRole("complementary", { name: "Details" });

// The sample SY27 schedule (made-up class names), with the clock on Tue Dec 1, 2026.
async function withSchedule(page) {
  await page.clock.install({ time: new Date("2026-12-01T09:00:00") });
  await page.goto("/#/settings");
  await page.locator('#backup input[type="file"]').setInputFiles(SETUP);
  await page.getByRole("button", { name: "Add setup" }).click();
  await expect(page.getByText(/Added 12 classes/)).toBeVisible();
}

// Work out dates in the page: returns { start, end, days, items, warnings }.
async function datesFor(page, className, startDate, items, shifts = {}) {
  return page.evaluate(
    async ({ className, startDate, items, shifts }) => {
      const sch = await import("/src/data/schedule.js");
      const sg = await import("/src/data/scheduling.js");
      const cl = await import("/src/data/classes.js");
      const schedule = await sch.loadSchedule();
      const klass = (await cl.listClasses()).find((c) => c.name === className);
      const d = sg.unitDates({ classId: klass?.id ?? "nobody", startDate, shifts }, items, schedule);
      return { ...d, items: Object.fromEntries(d.items) };
    },
    { className, startDate, items, shifts },
  );
}

const eightDays = [{ id: "a", startDay: 1, days: 2 }, { id: "b", startDay: 3, days: 6 }];

test("a unit's class days land on the class's real meeting days", async ({ page }) => {
  await withSchedule(page);
  // Test Class 06 is in group B: Rotation 5 runs Nov 30 – Dec 18 with no days off.
  const d = await datesFor(page, "Test Class 06", "2026-11-30", eightDays);
  expect([d.start, d.end, d.days.length]).toEqual(["2026-11-30", "2026-12-09", 8]);
  expect(d.items.b.dates[0]).toBe("2026-12-02");
  expect(d.warnings).toEqual([]);

  // Test Class 01 (group A, Rotation 4): Nov 2 and 3 are off, Nov 11 is a PD day.
  const e = await datesFor(page, "Test Class 01", "2026-11-02", [{ id: "x", startDay: 1, days: 6 }]);
  expect(e.days).toEqual(["2026-11-04", "2026-11-05", "2026-11-06", "2026-11-09", "2026-11-10", "2026-11-12"]);
  expect(e.warnings[0]).toMatch(/doesn’t meet on the chosen start date/);
});

test("a unit that runs past a rotation continues at the class's next rotation, with a warning", async ({ page }) => {
  await withSchedule(page);
  const d = await datesFor(page, "Test Class 06", "2026-12-15", eightDays);
  // Dec 15–18, then group B's next rotation (Rotation 8) starts Tue Feb 16.
  expect(d.days).toEqual(["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2027-02-16", "2027-02-17", "2027-02-18", "2027-02-19"]);
  expect(d.warnings.join(" ")).toMatch(/Runs past the end of Rotation 5/);
});

test("shifting an item for one class moves it by class meetings", async ({ page }) => {
  await withSchedule(page);
  const d = await datesFor(page, "Test Class 06", "2026-11-30", eightDays, { a: 1 });
  expect(d.items.a.dates).toEqual(["2026-12-01", "2026-12-02"]);
  expect(d.items.b.dates[0]).toBe("2026-12-02"); // the others don't move
});

test("a class that isn't in any class schedule uses every school day", async ({ page }) => {
  await page.goto("/#/settings");
  await page.evaluate(async () => {
    const cl = await import("/src/data/classes.js");
    await cl.saveClass({ name: "Loose class", grade: "3" });
  });
  const d = await datesFor(page, "Loose class", "2026-12-04", [{ id: "x", startDay: 1, days: 3 }]);
  expect(d.days).toEqual(["2026-12-04", "2026-12-07", "2026-12-08"]); // Fri, then Mon, Tue
  expect(d.warnings[0]).toMatch(/isn’t in a class schedule yet/);
});

test("schedule a unit for classes, shift one item for one class, change a start, unschedule", async ({ page }) => {
  await withSchedule(page);
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const db = await import("/src/data/db.js");
    const u = await c.createUnit({ grade: "5" });
    await c.saveUnit({ ...u, title: "Coil pots" });
    const a = await c.createItem({ unitId: u.id, startDay: 1, days: 2 });
    await c.saveItem({ ...a, title: "Coil practice" });
    const b = await c.createItem({ unitId: u.id, type: "project-work", startDay: 3, days: 6 });
    await c.saveItem({ ...b, title: "Build the pot" });
    await db.setSetting("classworkSelection", { unitId: u.id, itemId: null });
  });
  await page.goto("/#/classwork");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Coil pots");

  await page.keyboard.press("Shift+S");
  const dialog = page.getByRole("dialog", { name: "Schedule Coil pots" });
  await dialog.getByRole("button", { name: "Test Class 06" }).click();
  await dialog.getByRole("button", { name: "Test Class 10" }).click({ modifiers: ["Shift"] });
  // Defaults: each class's next meeting from today (Dec 1).
  await expect(dialog.getByLabel("Starts: Test Class 06")).toHaveValue("2026-12-01");
  await expect(dialog.getByLabel("Starts: Test Class 10")).toHaveValue("2027-01-05");
  await dialog.getByLabel("Starts: Test Class 06").fill("2026-11-30");
  await expect(dialog).toContainText("Nov 30 – Dec 9 · 8 class days");
  await dialog.getByRole("button", { name: "Schedule" }).click();

  const panel = details(page);
  const rows = panel.locator(".scheduled-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("Test Class 06");
  await expect(rows.nth(0)).toContainText("Nov 30 – Dec 9 · 8 class days");
  await expect(rows.nth(1)).toContainText("Test Class 10");

  // Shift "Coil practice" a day later for Test Class 06 only.
  await page.getByRole("region", { name: "Timeline" }).getByRole("button", { name: /^Coil practice,/ }).click();
  await panel.getByRole("button", { name: "Later for Test Class 06" }).click();
  const row06 = panel.locator(".scheduled-row", { hasText: "Test Class 06" });
  await expect(row06).toContainText("Dec 1 – Dec 2");
  await expect(row06).toContainText("moved 1 day later for this class");
  await expect(panel.locator(".scheduled-row", { hasText: "Test Class 10" })).not.toContainText("moved");
  await panel.getByRole("button", { name: "Reset for Test Class 06" }).click();
  await expect(row06).toContainText("Nov 30 – Dec 1");

  // Back to the unit summary: change a start date, then unschedule.
  await panel.getByRole("button", { name: "‹ Back to folder summary" }).click();
  await rows.nth(1).getByRole("button", { name: "Change start…" }).click();
  await page.getByRole("dialog").getByLabel("Start date").fill("2027-01-11");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(rows.nth(1)).toContainText("Jan 11 – Jan 21");
  await rows.nth(0).getByRole("button", { name: "Unschedule…" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove from calendar" }).click();
  await expect(rows).toHaveCount(1);
});

test("standalone classwork is scheduled on a date; deleting it removes the schedule", async ({ page }) => {
  await withSchedule(page);
  await page.goto("/#/classwork");
  await expect(page.getByRole("navigation", { name: "Views and folders" })).toBeVisible();
  await page.keyboard.press("Shift+N");
  await expect(page.getByLabel("Title")).toBeFocused();
  await page.keyboard.type("Friday warm-up");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Shift+S");
  const dialog = page.getByRole("dialog", { name: "Schedule Friday warm-up" });
  await dialog.getByRole("button", { name: "Test Class 06" }).click();
  await dialog.getByLabel("Date: Test Class 06").fill("2026-12-04");
  await dialog.getByRole("button", { name: "Schedule" }).click();
  await expect(page.locator(".scheduled-row")).toContainText("Test Class 06 · Fri, Dec 4");

  await page.getByRole("button", { name: /^Delete/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  const left = await page.evaluate(async () => (await (await import("/src/data/scheduling.js")).listPlacements()).length);
  expect(left).toBe(0);
});

test("the Schedule box shows when the class meets, what's planned, and picks a day by click", async ({ page }) => {
  await withSchedule(page);
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const sg = await import("/src/data/scheduling.js");
    const cl = await import("/src/data/classes.js");
    const db = await import("/src/data/db.js");
    const k = (await cl.listClasses()).find((x) => x.name === "Test Class 06");
    // Something already planned: a 3-day unit from Nov 30.
    const old = await c.createUnit({ grade: "5" });
    await c.saveUnit({ ...old, title: "Drawing warm-ups" });
    const w = await c.createItem({ unitId: old.id, startDay: 1, days: 3 });
    await c.saveItem({ ...w, title: "Sketches" });
    await sg.scheduleUnit(old.id, [{ classId: k.id, date: "2026-11-30" }]);
    // The unit to schedule: 4 class days.
    const u = await c.createUnit({ grade: "5" });
    await c.saveUnit({ ...u, title: "Coil pots" });
    const a = await c.createItem({ unitId: u.id, startDay: 1, days: 4 });
    await c.saveItem({ ...a, title: "Coils" });
    await db.setSetting("classworkSelection", { unitId: u.id, itemId: null });
  });
  await page.goto("/#/classwork");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Coil pots");
  await page.keyboard.press("Shift+S");
  const dialog = page.getByRole("dialog", { name: "Schedule Coil pots" });
  await dialog.getByRole("button", { name: "Test Class 06" }).click();

  const cal = dialog.locator(".schedule-calendar");
  await expect(cal.getByRole("heading", { name: "When Test Class 06 meets" })).toBeVisible();
  // Its stretches of meetings from today: Rotation 5 (Dec 1 on), then Rotation 8.
  await expect(cal.locator(".cc-runs")).toContainText("Dec 1 – Dec 18 · 14 days, 12 free");
  await expect(cal.locator(".cc-runs")).toContainText("Feb 16 – Mar 5");
  await expect(cal.getByRole("heading", { name: "December 2026" })).toBeVisible();
  // Planned days are marked; days it doesn't meet aren't buttons.
  await expect(cal.getByRole("button", { name: /^Tue, Dec 1, Drawing warm-ups/ })).toBeVisible();
  await expect(cal.getByRole("button", { name: /^Mon, Dec 21/ })).toHaveCount(0);
  // The default start (Dec 1) and its 4 class days are shown as chosen.
  await expect(cal.locator("button.cc-span")).toHaveCount(4);

  // Click a free day: it becomes the start date, and the preview follows.
  await cal.getByRole("button", { name: /^Mon, Dec 7, Nothing planned/ }).click();
  await expect(dialog.getByLabel("Starts: Test Class 06")).toHaveValue("2026-12-07");
  await expect(dialog).toContainText("Dec 7 – Dec 10 · 4 class days");
  await expect(cal.getByRole("button", { name: /^Thu, Dec 10, Nothing planned, chosen/ })).toBeVisible();

  // Later months, then schedule.
  await cal.getByRole("button", { name: "Later months" }).click();
  await expect(cal.getByRole("heading", { name: "January 2027" })).toBeVisible();
  await dialog.getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".scheduled-row", { hasText: "Test Class 06" })).toContainText("Dec 7 – Dec 10");
});
