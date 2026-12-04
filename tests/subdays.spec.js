import { test, expect } from "@playwright/test";
import path from "node:path";

const SETUP = path.join(import.meta.dirname, "fixtures", "sample-setup.json");

async function withSchedule(page) {
  await page.clock.install({ time: new Date("2026-12-01T09:00:00") });
  await page.goto("/#/settings");
  await page.locator('#backup input[type="file"]').setInputFiles(SETUP);
  await page.getByRole("button", { name: "Add setup" }).click();
  await expect(page.getByText(/Added 12 classes/)).toBeVisible();
}

// Save a sub day directly: effects by class name.
async function addSubDay(page, date, effectsByName, periodNames = []) {
  await page.evaluate(
    async ({ date, effectsByName, periodNames }) => {
      const cl = await import("/src/data/classes.js");
      const sch = await import("/src/data/schedule.js");
      const ab = await import("/src/data/absences.js");
      const classes = await cl.listClasses();
      const periods = await sch.listPeriods();
      const effects = Object.fromEntries(Object.entries(effectsByName).map(([name, e]) => [classes.find((c) => c.name === name).id, e]));
      const periodIds = periodNames.map((n) => periods.find((p) => p.name === n).id);
      await ab.saveAbsence({ date, periodIds, note: "", effects });
    },
    { date, effectsByName, periodNames },
  );
}

async function unitDays(page, className, startDate, length) {
  return page.evaluate(
    async ({ className, startDate, length }) => {
      const sch = await import("/src/data/schedule.js");
      const sg = await import("/src/data/scheduling.js");
      const cl = await import("/src/data/classes.js");
      const schedule = await sch.loadSchedule();
      const k = (await cl.listClasses()).find((c) => c.name === className);
      const d = sg.unitDates({ classId: k.id, startDate, shifts: {} }, [{ id: "x", startDay: 1, days: length }], schedule);
      return { days: d.days, warnings: d.warnings };
    },
    { className, startDate, length },
  );
}

test("a pushed sub day doesn't count as a class day; a kept one changes nothing", async ({ page }) => {
  await withSchedule(page);
  await addSubDay(page, "2026-12-02", { "Test Class 06": "push", "Test Class 05": "keep" });
  const pushed = await unitDays(page, "Test Class 06", "2026-11-30", 8);
  expect(pushed.days).toEqual(["2026-11-30", "2026-12-01", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"]);
  expect(pushed.warnings.join(" ")).toMatch(/Sub day Wed, Dec 2/);
  const kept = await unitDays(page, "Test Class 05", "2026-11-30", 8);
  expect(kept.days[kept.days.length - 1]).toBe("2026-12-09");
});

test("standalone classwork on a pushed sub day moves to the class's next meeting", async ({ page }) => {
  await withSchedule(page);
  await addSubDay(page, "2026-12-04", { "Test Class 06": "push" });
  const moved = await page.evaluate(async () => {
    const sch = await import("/src/data/schedule.js");
    const sg = await import("/src/data/scheduling.js");
    const cl = await import("/src/data/classes.js");
    const schedule = await sch.loadSchedule();
    const k = (await cl.listClasses()).find((c) => c.name === "Test Class 06");
    return sg.effectiveDate({ classId: k.id, date: "2026-12-04" }, schedule);
  });
  expect(moved).toEqual({ date: "2026-12-07", movedFrom: "2026-12-04" }); // Fri → Mon
});

test("the dialog lists the classes you'd miss, by period, and saves each choice", async ({ page }) => {
  await withSchedule(page);
  await page.goto("/#/calendar");
  await expect(page.getByRole("heading", { name: "Week of Nov 30" })).toBeVisible();
  await page.keyboard.press("Shift+D");
  const dialog = page.getByRole("dialog", { name: "Add a sub day" });
  await dialog.getByLabel("Date").fill("2026-12-02");
  // Whole day: all four group-B classes.
  await expect(dialog.locator(".sub-affected tbody tr")).toHaveCount(4);
  await dialog.getByLabel("Only some periods").check();
  await dialog.getByLabel(/Period 3/).check();
  await dialog.getByLabel(/Period 4/).check();
  await expect(dialog.locator(".sub-affected tbody tr")).toHaveText([/Period 3\s*Test Class 07/, /Period 4\s*Test Class 08/]);
  await dialog.getByLabel("Classwork for Test Class 08").selectOption("keep");
  await dialog.getByLabel(/Note/).fill("Plans on the desk");
  await dialog.getByRole("button", { name: "Add sub day" }).click();
  await expect(page.locator(".toolbar-status")).toContainText("pushed later for 1 class");

  await page.goto("/#/settings/sub-days");
  const section = page.getByRole("region", { name: "Sub days" });
  await expect(section).toContainText("Wed, Dec 2 · Period 3, Period 4");
  await expect(section).toContainText("Pushed later: Test Class 07");
  await expect(section).toContainText("Sub teaches the plan: Test Class 08");
  await expect(section).toContainText("Plans on the desk");
});

test("deleting a sub day moves pushed work back", async ({ page }) => {
  await withSchedule(page);
  await addSubDay(page, "2026-12-02", { "Test Class 06": "push" });
  await page.goto("/#/settings/sub-days");
  const section = page.getByRole("region", { name: "Sub days" });
  await section.getByRole("button", { name: /Edit sub day/ }).click();
  await page.getByRole("dialog", { name: "Edit sub day" }).getByRole("button", { name: "Delete sub day…" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete sub day" }).click();
  await expect(section).toContainText("No sub days yet.");
  const after = await unitDays(page, "Test Class 06", "2026-11-30", 8);
  expect(after.days[after.days.length - 1]).toBe("2026-12-09");
});

test("only one sub day per date: the box points to the existing one", async ({ page }) => {
  await withSchedule(page);
  await addSubDay(page, "2026-12-02", { "Test Class 06": "push" });
  await page.goto("/#/settings/sub-days");
  const section = page.getByRole("region", { name: "Sub days" });
  await section.getByRole("button", { name: "+ Add sub day" }).click();
  // Today (Dec 1) has none, so a new box opens; pick Dec 2, which has one.
  const dialog = page.getByRole("dialog", { name: "Add a sub day" });
  await dialog.getByLabel("Date").fill("2026-12-02");
  await expect(dialog.getByRole("alert").first()).toContainText("There’s already a sub day on Wed, Dec 2");
  await expect(dialog.getByRole("button", { name: "Add sub day" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Edit that one" }).click();
  await expect(page.getByRole("dialog", { name: "Edit sub day" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(section.locator(".scheduled-row")).toHaveCount(1);
});

test("starting a sub day on a date that has one opens the existing one", async ({ page }) => {
  await withSchedule(page);
  await addSubDay(page, "2026-12-01", { "Test Class 06": "push" }); // today
  await page.goto("/#/calendar");
  await expect(page.getByRole("heading", { name: "Week of Nov 30" })).toBeVisible();
  await page.keyboard.press("Shift+D");
  await expect(page.getByRole("dialog", { name: "Edit sub day" })).toBeVisible();
});
