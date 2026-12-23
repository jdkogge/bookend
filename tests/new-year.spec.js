import { test, expect } from "@playwright/test";
import { undoKey } from "./helpers.js";

// A year with a class, a graded exit ticket on the Schedule, a star, a
// note, a sub day and a no-school day.
async function setup(page) {
  await page.clock.install({ time: new Date("2026-06-15T09:00:00") });
  await page.goto("/#/settings/school-year");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const sch = await import("/src/data/schedule.js");
    const db = await import("/src/data/db.js");
    await sch.saveScheduleSettings({ yearStart: "2025-08-25", yearEnd: "2026-06-12" });
    await sch.saveNoSchoolDay({ start: "2025-11-27", label: "Thanksgiving" });
    const k = await c.saveClass({ name: "3A", grade: "3" });
    await c.addStudents(k.id, ["Ana", "Ben"]);
    const [ana] = await c.listStudents(k.id);
    const ticket = await w.createItem({ type: "exit-ticket", grade: "3" });
    await w.saveItem({ ...ticket, title: "Exit ticket: color" });
    await s.scheduleItem(ticket.id, [{ classId: k.id, date: "2026-06-01" }]);
    await db.put("submissions", { itemId: ticket.id, classId: k.id, studentId: ana.id, status: "done" });
    await db.put("merits", { classId: k.id, studentId: ana.id, date: "2026-06-01", delta: 1 });
    await db.put("studentNotes", { classId: k.id, studentId: ana.id, date: "2026-06-01", text: "Helped" });
    await db.put("absences", { date: "2026-06-02", periodIds: [], note: "", effects: {} });
  });
  await page.reload();
}

const counts = (page) =>
  page.evaluate(async () => {
    const db = await import("/src/data/db.js");
    const n = await db.countAll();
    const schedule = await db.getSetting("schedule");
    return { ...n, yearStart: schedule.yearStart };
  });

test("the end-of-year guide saves a final backup, then clears last year and keeps the plans", async ({ page }) => {
  await setup(page);
  await page.getByRole("button", { name: "Start a new school year…" }).click();
  const guide = page.getByRole("dialog", { name: "Start a new school year" });
  await expect(guide).toContainText("Step 1 of 5 · Final backup");
  await expect(guide.getByRole("button", { name: "Don’t show guides" })).toHaveCount(0);

  // Nothing moves on until the final backup is saved.
  await guide.getByRole("button", { name: /Next/ }).click();
  await expect(guide).toContainText("Save the final backup first");
  const downloadPromise = page.waitForEvent("download");
  await guide.getByRole("button", { name: "Save the final backup" }).click();
  expect((await downloadPromise).suggestedFilename()).toBe("bookended-2025-26-final.json");
  await guide.getByRole("button", { name: /Next/ }).click();

  await expect(guide).toContainText("Grades and reports");
  await guide.getByRole("button", { name: /Next/ }).click();
  await expect(guide).toContainText("1 grade (with flags on work and curves)");
  await expect(guide.getByLabel("Keep the classes, with empty rosters")).toBeChecked();
  await guide.getByRole("button", { name: /Next/ }).click();

  // The new dates start a year later.
  await expect(guide.getByLabel("First day of school")).toHaveValue("2026-08-25");
  await guide.getByLabel("First day of school").fill("2026-05-01");
  await guide.getByRole("button", { name: /Next/ }).click();
  await expect(guide).toContainText("The new year should start after 2025-26 ends.");
  await guide.getByLabel("First day of school").fill("2026-08-24");
  await guide.getByRole("button", { name: /Next/ }).click();

  // Confirming starts on Cancel; cancelling changes nothing.
  await guide.getByRole("button", { name: /Start the new school year/ }).click();
  const confirm = page.getByRole("dialog", { name: /Clear 2025-26 and start 2026-27/ });
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(guide).toContainText("Nothing was changed.");
  expect((await counts(page)).submissions).toBe(1);

  await guide.getByRole("button", { name: /Start the new school year/ }).click();
  await confirm.getByRole("button", { name: "Start the new school year" }).click();
  await expect(guide).toBeHidden();
  const after = await counts(page);
  expect(after).toMatchObject({ submissions: 0, merits: 0, studentNotes: 0, absences: 0, scheduled: 0, noSchoolDays: 0, students: 0, classes: 1, assignments: 1, yearStart: "2026-08-24" });

  // One Undo step brings last year back.
  await page.keyboard.press(undoKey);
  await expect.poll(async () => (await counts(page)).submissions).toBe(1);
  expect(await counts(page)).toMatchObject({ students: 2, scheduled: 1, noSchoolDays: 1, yearStart: "2025-08-25" });
});

test("the end-of-year guide can remove the classes too", async ({ page }) => {
  await setup(page);
  await page.evaluate(async () => {
    const y = await import("/src/data/new-year.js");
    await y.startNewYear({ yearStart: "2026-08-24", yearEnd: "2027-06-11", removeClasses: true });
  });
  expect(await counts(page)).toMatchObject({ classes: 0, students: 0, assignments: 1 });
});
