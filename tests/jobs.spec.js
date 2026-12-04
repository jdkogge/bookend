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

test("a job can be for some classes only, and for days with one lesson in a unit only", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-03T07:00:00") }); // Thursday
  await page.goto("/#/settings/jobs");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const sch = await import("/src/data/schedule.js");
    const j = await import("/src/data/jobs.js");
    await sch.saveScheduleSettings({ kind: "regular", yearStart: "2026-08-24", yearEnd: "2027-06-10" });
    const p1 = await sch.savePeriod({ name: "Period 1", start: "08:00", end: "08:50" });
    const p2 = await sch.savePeriod({ name: "Period 2", start: "09:00", end: "09:50" });
    const k = await c.saveClass({ name: "Test K", grade: "K" });
    const e = await c.saveClass({ name: "Test 8", grade: "8" });
    await sch.saveGroup({ name: "Everyday", slots: [{ periodId: p1.id, classId: k.id }, { periodId: p2.id, classId: e.id }] });
    await c.addStudents(k.id, ["Ana", "Ben"]);
    await c.addStudents(e.id, ["Cy", "Dee"]);
    await j.addJob("Door holder");
    await j.addJob("Clay collector");
    // A unit with two lessons; only "Coil pots" (day 2) needs a clay collector.
    const unit = await w.createUnit({ grade: "8" });
    await w.saveUnit({ ...unit, title: "Clay" });
    const a = await w.createItem({ unitId: unit.id, startDay: 1 });
    await w.saveItem({ ...a, title: "Sketching" });
    const b = await w.createItem({ unitId: unit.id, startDay: 2 });
    await w.saveItem({ ...b, title: "Coil pots" });
    await s.scheduleUnit(unit.id, [{ classId: e.id, date: "2026-12-02" }]);
  });
  await page.reload();
  const section = page.locator("#jobs");
  await expect(section).toContainText("Every class · every day");

  // Door holder: kindergarten only.
  await section.getByRole("button", { name: "Classes and days for Door holder" }).click();
  let dialog = page.getByRole("dialog", { name: "Classes and days · Door holder" });
  await dialog.getByRole("checkbox", { name: "Test K" }).check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(section).toContainText("Test K · every day");

  // Clay collector: only on days with the Coil pots lesson (no classwork types to pick).
  await section.getByRole("button", { name: "Classes and days for Clay collector" }).click();
  dialog = page.getByRole("dialog", { name: "Classes and days · Clay collector" });
  await expect(dialog.getByRole("checkbox", { name: "Critique", exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("checkbox", { name: "Clay (whole unit)" })).toBeVisible();
  await dialog.getByRole("checkbox", { name: "Coil pots" }).check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(section).toContainText("Every class · only days with Coil pots");

  // Day view (Thursday = unit day 2, Coil pots): K has Door holder, no
  // Clay collector (no clay there); 8th grade has Clay collector, no Door holder.
  await page.evaluate(async () => (await import("/src/data/db.js")).setSetting("calendarView", "day"));
  await page.goto("/#/calendar");
  const blocks = page.locator(".it-class");
  await expect(blocks.nth(0)).toContainText("Door holder");
  await expect(blocks.nth(0)).not.toContainText("Clay collector");
  await expect(blocks.nth(1)).toContainText("Clay collector");
  await expect(blocks.nth(1)).not.toContainText("Door holder");
  // Friday: unit day 3, no Coil pots, so no Clay collector.
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".it-date")).toHaveText(/Friday/);
  await expect(page.locator(".itinerary")).not.toContainText("Clay collector");
});

test("jobs can go in folders that open and close", async ({ page }) => {
  await page.goto("/#/settings/jobs");
  await page.evaluate(async () => {
    const j = await import("/src/data/jobs.js");
    for (const name of ["Door holder", "Clay collector", "Table wiper"]) await j.addJob(name);
  });
  await page.reload();
  const section = page.locator("#jobs");

  // + Add folder: name it, then tick the jobs that go in it.
  await section.getByRole("button", { name: "+ Add folder" }).click();
  await page.getByRole("dialog", { name: "New folder" }).getByLabel("Folder name").fill("Clay");
  await page.getByRole("dialog", { name: "New folder" }).getByRole("button", { name: "Save" }).click();
  const pick = page.getByRole("dialog", { name: "Jobs in Clay" });
  await pick.getByRole("checkbox", { name: /Clay collector/ }).check();
  await pick.getByRole("button", { name: /Done|Save|OK/ }).click();
  const clay = section.getByRole("list", { name: "Jobs in Clay" });
  await expect(clay.getByRole("textbox")).toHaveValue("Clay collector");

  // A job's Folder menu moves it in.
  await section.getByLabel("Table wiper: folder").selectOption("Clay");
  await expect(clay.getByRole("textbox")).toHaveCount(2);

  // Close the folder: its jobs are hidden, and it stays closed after a reload.
  const toggle = section.getByRole("button", { name: /Clay 2 jobs/ });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(section.getByLabel("Table wiper: folder")).toHaveCount(0);
  await page.reload();
  await expect(section.getByRole("button", { name: /Clay 2 jobs/ })).toHaveAttribute("aria-expanded", "false");
  await section.getByRole("button", { name: /Clay 2 jobs/ }).click();

  // Rename, then remove the folder: the jobs stay.
  await section.getByRole("button", { name: "Rename folder Clay" }).click();
  await page.getByRole("dialog").getByLabel("Folder name").fill("Clay days");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(section.getByRole("list", { name: "Jobs in Clay days" }).getByRole("textbox")).toHaveCount(2);
  await section.getByRole("button", { name: "Remove folder Clay days" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove folder" }).click();
  await expect(section.getByRole("list", { name: /Jobs in/ })).toHaveCount(0);
  await expect(section.getByRole("textbox")).toHaveCount(3);
});
