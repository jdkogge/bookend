import { test, expect } from "@playwright/test";
import { seedClass } from "./helpers.js";

const box = (page) => page.getByRole("region", { name: "Jobs" });

async function setup(page) {
  await page.clock.install({ time: new Date("2026-12-03T09:00:00") });
  await page.goto("/#/classes");
  await seedClass(page, { students: ["Ana", "Ben", "Cara", "Dev"], current: true });
}

test("jobs are added in Settings and rotate weekly through the roster", async ({ page }) => {
  await setup(page);
  await page.goto("/#/settings/jobs");
  const section = page.locator("#jobs");
  await expect(section.getByRole("list", { name: "Jobs" })).toContainText("No jobs yet."); // loaded
  await section.getByRole("button", { name: "+ Add job" }).click();
  await expect(section.getByLabel("Job 1 name")).toBeFocused();
  await page.keyboard.type("Materials");
  await page.keyboard.press("Enter");
  await section.getByRole("button", { name: "+ Add job" }).click();
  await expect(section.getByLabel("Job 2 name")).toBeFocused();
  await page.keyboard.type("Cleanup");
  await page.keyboard.press("Enter");
  await section.getByLabel("Cleanup: students").selectOption("2");
  // Both are new, so not in use yet: they sleep until Where used… is set.
  await expect(section.locator(".job-asleep")).toHaveCount(2);
  await page.evaluate(async () => {
    const j = await import("/src/data/jobs.js");
    for (const job of await j.listJobs()) await j.updateJob(job.id, { everyClass: true });
  });
  await expect(section.locator(".job-asleep")).toHaveCount(0);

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
    const job = await j.addJob("Materials");
    await j.updateJob(job.id, { everyClass: true });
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

test("a job can be for some classes only, and for days with one lesson in a folder only", async ({ page }) => {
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
  await expect(section.locator(".job-asleep")).toHaveCount(2);
  await expect(section).toContainText("Not in use");

  // Door holder: kindergarten only.
  await section.getByRole("button", { name: "Where Door holder is used" }).click();
  let dialog = page.getByRole("dialog", { name: "Where used · Door holder" });
  await dialog.getByRole("checkbox", { name: "Test K" }).check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(section).toContainText("Test K · every day");

  // Clay collector: only on days with the Coil pots lesson (no classwork types to pick).
  await section.getByRole("button", { name: "Where Clay collector is used" }).click();
  dialog = page.getByRole("dialog", { name: "Where used · Clay collector" });
  await expect(dialog.getByRole("checkbox", { name: "Critique", exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("checkbox", { name: "Clay (whole folder)" })).toBeVisible();
  await dialog.getByRole("checkbox", { name: "Coil pots" }).check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(section).toContainText("Any class · only days with Coil pots");

  // Teach (Thursday = folder day 2, Coil pots): K has Door holder, no
  // Clay collector (no clay there); 8th grade has Clay collector, no Door holder.
  await page.goto("/#/teach");
  const head = page.locator(".t-head");
  const panel = page.locator("#right-panel-body"); // jobs are in the right panel
  await expect(head).toContainText("Test K");
  await expect(panel).toContainText("Door holder");
  await expect(panel).not.toContainText("Clay collector");
  await page.keyboard.press("ArrowRight"); // the next class today
  await expect(head).toContainText("Test 8");
  await expect(panel).toContainText("Clay collector");
  await expect(panel).not.toContainText("Door holder");
  // Friday: folder day 3, no Coil pots, so no Clay collector.
  await page.keyboard.press("Shift+ArrowRight"); // this class's next meeting
  await expect(head).toContainText("Fri");
  await expect(head).toContainText("Test 8");
  await expect(panel).not.toContainText("Clay collector");
});

test("jobs can go in groups that open and close", async ({ page }) => {
  await page.goto("/#/settings/jobs");
  await page.evaluate(async () => {
    const j = await import("/src/data/jobs.js");
    for (const name of ["Door holder", "Clay collector", "Table wiper"]) await j.addJob(name);
  });
  await page.reload();
  const section = page.locator("#jobs");
  await expect(section.getByLabel("Table wiper: group")).toBeVisible(); // loaded

  // + Add folder: name it, then tick the jobs that go in it.
  await section.getByRole("button", { name: "+ Add group" }).click();
  await page.getByRole("dialog", { name: "New group" }).getByLabel("Group name").fill("Clay");
  await page.getByRole("dialog", { name: "New group" }).getByRole("button", { name: "Save" }).click();
  const pick = page.getByRole("dialog", { name: "Jobs in Clay" });
  await pick.getByRole("checkbox", { name: /Clay collector/ }).check();
  await pick.getByRole("button", { name: /Done|Save|OK/ }).click();
  const clay = section.getByRole("list", { name: "Jobs in Clay" });
  await expect(clay.getByRole("searchbox")).toHaveValue("Clay collector");

  // A job's Folder menu moves it in.
  await section.getByLabel("Table wiper: group").selectOption("Clay");
  await expect(clay.getByRole("searchbox")).toHaveCount(2);

  // Close the folder: its jobs are hidden, and it stays closed after a reload.
  const toggle = section.getByRole("button", { name: /Clay · 2 jobs/ });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(section.getByLabel("Table wiper: group")).toHaveCount(0);
  await page.reload();
  await expect(section.getByRole("button", { name: /Clay · 2 jobs/ })).toHaveAttribute("aria-expanded", "false");
  await section.getByRole("button", { name: /Clay · 2 jobs/ }).click();

  // Rename, then remove the folder: the jobs stay.
  await section.getByRole("button", { name: "Rename group Clay" }).click();
  await page.getByRole("dialog").getByLabel("Group name").fill("Clay days");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(section.getByRole("list", { name: "Jobs in Clay days" }).getByRole("searchbox")).toHaveCount(2);
  await section.getByRole("button", { name: "Remove group Clay days" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove group" }).click();
  await expect(section.getByRole("list", { name: /Jobs in/ })).toHaveCount(0);
  await expect(section.getByRole("searchbox")).toHaveCount(3);
});

// Two classes (K and 3rd) meeting every day, each with students, plus a
// "Primary" K–2nd band and a 3-day Clay unit scheduled in 3rd grade from
// Wednesday Dec 2.
async function twoClasses(page) {
  await page.clock.install({ time: new Date("2026-12-03T07:00:00") }); // Thursday
  await page.goto("/#/settings/jobs");
  return page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const sch = await import("/src/data/schedule.js");
    const db = await import("/src/data/db.js");
    await sch.saveScheduleSettings({ kind: "regular", yearStart: "2026-08-24", yearEnd: "2027-06-10" });
    const p1 = await sch.savePeriod({ name: "Period 1", start: "08:00", end: "08:50" });
    const p2 = await sch.savePeriod({ name: "Period 2", start: "09:00", end: "09:50" });
    const k = await c.saveClass({ name: "Test K", grade: "K" });
    const t = await c.saveClass({ name: "Test 3", grade: "3" });
    await sch.saveGroup({ name: "Everyday", slots: [{ periodId: p1.id, classId: k.id }, { periodId: p2.id, classId: t.id }] });
    await c.addStudents(k.id, ["Ana", "Ben", "Cara"]);
    await c.addStudents(t.id, ["Cy", "Dee", "Eli"]);
    await db.setDataSetting("gradeBands", [{ id: "band-p", name: "Primary", from: "K", to: "2" }]);
    const unit = await w.createUnit({ grade: "3" });
    await w.saveUnit({ ...unit, title: "Clay" });
    const it = await w.createItem({ unitId: unit.id, startDay: 1, days: 3 });
    await w.saveItem({ ...it, title: "Pinch pots" });
    await s.scheduleUnit(unit.id, [{ classId: t.id, date: "2026-12-02" }]);
    await c.setCurrentClassId(t.id);
    return { k: k.id, t: t.id, unit: unit.id };
  });
}

test("a group's Where used covers all its jobs: a Clay group on clay days, a Primary group for a grade band", async ({ page }) => {
  const ids = await twoClasses(page);
  await page.evaluate(async () => {
    const j = await import("/src/data/jobs.js");
    for (const name of ["Clay collector", "Slip mixer"]) await j.addJob(name);
    await j.addJob("Door holder");
    await j.addJob("Line leader"); // left asleep
    const jobs = await j.listJobs();
    await j.setJobsFolder(jobs.filter((x) => x.name !== "Door holder" && x.name !== "Line leader").map((x) => x.id), "Clay");
    await j.setJobsFolder(jobs.filter((x) => x.name === "Door holder").map((x) => x.id), "Primary");
  });
  await page.reload();
  const section = page.locator("#jobs");
  await expect(section).toContainText("Not in use yet. Choose Where used…");

  // Clay folder: on days with the Clay unit.
  await section.getByRole("button", { name: "Where Clay is used" }).click();
  let dialog = page.getByRole("dialog", { name: "Where used · Clay" });
  await dialog.getByRole("checkbox", { name: "Clay (whole folder)" }).check();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(section).toContainText("Any class · only days with Clay");
  await expect(section).toContainText("Wherever Clay is used");

  // Primary folder: the Primary band.
  await section.getByRole("button", { name: "Where Primary is used" }).click();
  dialog = page.getByRole("dialog", { name: "Where used · Primary" });
  await dialog.getByRole("checkbox", { name: /Primary/ }).check();
  // Ticking the band ticks (and greys) its classes, so it's clear who's in it.
  const kBox = dialog.getByRole("checkbox", { name: /Test K/ });
  await expect(kBox).toBeChecked();
  await expect(kBox).toBeDisabled();
  await expect(dialog).toContainText("Test K (in Primary)");
  await expect(dialog.getByRole("checkbox", { name: /Test 3/ })).not.toBeChecked();
  // Every class ticks everything; unticking it puts the band's ticks back.
  await dialog.getByRole("checkbox", { name: "Every class", exact: true }).check();
  await expect(dialog.getByRole("checkbox", { name: /Test 3/ })).toBeChecked();
  await dialog.getByRole("checkbox", { name: "Every class", exact: true }).uncheck();
  await expect(dialog.getByRole("checkbox", { name: /Test 3/ })).not.toBeChecked();
  await expect(kBox).toBeChecked();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(section).toContainText("Primary · every day");
  await expect(section.locator(".job-asleep")).toHaveCount(1); // Line leader

  // Classes: 3rd grade has the clay jobs this week; K has Door holder only.
  await page.goto("/#/classes");
  await expect(box(page).locator("dt")).toHaveText(["Clay collector", "Slip mixer"]);
  await expect(box(page)).toContainText("(only some days)");
  await box(page).getByRole("button", { name: "Next week" }).click(); // Clay ended Friday
  await expect(box(page)).toContainText("No jobs for this class this week");
  await page.evaluate(async (id) => (await import("/src/data/classes.js")).setCurrentClassId(id), ids.k);
  await page.reload();
  await expect(box(page).locator("dt")).toHaveText(["Door holder"]);

  // A folder rename keeps where it's used.
  await page.goto("/#/settings/jobs");
  await section.getByRole("button", { name: "Rename group Clay" }).click();
  await page.getByRole("dialog").getByLabel("Group name").fill("Clay days");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(section).toContainText("Wherever Clay days is used");
});

test("jobs can rotate every school day", async ({ page }) => {
  await twoClasses(page);
  await page.evaluate(async () => {
    const j = await import("/src/data/jobs.js");
    const job = await j.addJob("Materials");
    await j.updateJob(job.id, { everyClass: true });
  });
  await page.reload();
  await page.locator("#jobs").getByLabel("How often jobs rotate").selectOption("day");
  await page.goto("/#/classes");
  await expect(box(page)).toContainText("Today");
  const first = await box(page).locator("dd").textContent();
  await box(page).getByRole("button", { name: "Next day" }).click();
  await expect(box(page)).toContainText("Dec 4");
  const second = await box(page).locator("dd").textContent();
  expect(second).not.toBe(first);
  // Friday → Monday skips the weekend.
  await box(page).getByRole("button", { name: "Next day" }).click();
  await expect(box(page)).toContainText("Dec 7");
});

test("a folder's cover in Plans picks the job groups and jobs it needs", async ({ page }) => {
  const ids = await twoClasses(page);
  await page.evaluate(async (unitId) => {
    const j = await import("/src/data/jobs.js");
    const db = await import("/src/data/db.js");
    const a = await j.addJob("Clay collector");
    const b = await j.addJob("Slip mixer");
    await j.addJob("Table wiper");
    await j.setJobsFolder([a.id, b.id], "Clay");
    await db.setSetting("classworkSelection", { unitId, itemId: null, level: "cover" });
  }, ids.unit);
  await page.goto("/#/classwork");
  const jobs = page.locator(".cover-written dd").filter({ has: page.getByRole("button", { name: /Choose jobs/ }) });
  await expect(jobs).toContainText("None");
  await jobs.getByRole("button", { name: /Choose jobs/ }).click();
  const dialog = page.getByRole("dialog", { name: "Jobs needed" });
  await dialog.getByRole("checkbox", { name: /Clay \(group, 2 jobs\)/ }).check();
  await dialog.getByRole("checkbox", { name: /Table wiper/ }).check();
  await dialog.getByRole("button", { name: /Done|Save|OK/ }).click();
  await expect(jobs).toContainText("Clay (2 jobs), Table wiper");

  // Setup → Jobs shows the same.
  await page.goto("/#/settings/jobs");
  const section = page.locator("#jobs");
  await expect(section.locator(".job-folder-scope")).toHaveText("Any class · only days with Clay");
  await expect(section.locator(".job-asleep")).toHaveCount(0);

  // And 3rd grade (which has the Clay unit this week) rotates all three.
  await page.goto("/#/classes");
  await expect(box(page).locator("dt")).toHaveText(["Clay collector", "Slip mixer", "Table wiper"]);
});

test("a table job is done by one seat at each table and rotates through the seats", async ({ page }) => {
  await twoClasses(page);
  await page.evaluate(async () => {
    const j = await import("/src/data/jobs.js");
    const job = await j.addJob("Materials");
    await j.updateJob(job.id, { everyClass: true });
  });
  // Table jobs have their own section in Setup.
  await page.goto("/#/settings/table-jobs");
  const section = page.locator("#table-jobs");
  await expect(section).toContainText("● Red, ● Blue, ● Green, ● Yellow");
  for (const [i, name] of ["Clay getter", "Table wiper"].entries()) {
    await section.getByRole("button", { name: "+ Add table job" }).click();
    await expect(section.getByLabel(`Table job ${i + 1} name`)).toBeFocused();
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");
  }
  await expect(section.locator(".job-asleep")).toHaveCount(2);
  await page.evaluate(async () => {
    const j = await import("/src/data/jobs.js");
    for (const job of await j.listJobs()) if (job.perTable) await j.updateJob(job.id, { everyClass: true });
  });
  await expect(section.locator(".job-asleep")).toHaveCount(0);
  // They aren't listed with the other jobs.
  await page.goto("/#/settings/jobs");
  await expect(page.locator("#jobs")).toContainText("Materials");
  await expect(page.locator("#jobs .job-list")).not.toContainText("Clay getter");

  await page.goto("/#/classes");
  // Two table jobs, two different seats; Materials still goes to a student.
  const seats = ["Reds", "Blues", "Greens", "Yellows"];
  const seatOf = async (job) => {
    const text = await box(page).locator("dt", { hasText: job }).locator("+ dd").textContent();
    return seats.find((s) => text.includes(s));
  };
  await expect(box(page)).toContainText("at each table");
  const clay = await seatOf("Clay getter");
  const wiper = await seatOf("Table wiper");
  expect(clay).toBeTruthy();
  expect(wiper).toBeTruthy();
  expect(wiper).not.toBe(clay);
  await expect(box(page).locator("dt", { hasText: "Materials" }).locator("+ dd")).toHaveText(/Cy|Dee|Eli/);
  // Next week the seat moves on.
  await box(page).getByRole("button", { name: "Next week" }).click();
  await expect(box(page)).toContainText("Week of Dec 7");
  expect(seats.indexOf(await seatOf("Clay getter"))).toBe((seats.indexOf(clay) + 1) % 4);

  // Set by hand: Greens get clay this week.
  await box(page).getByRole("button", { name: "This week" }).click();
  await box(page).getByRole("button", { name: "Change jobs…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Clay getter: seat").selectOption("Greens at each table");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(box(page)).toContainText("set by hand");
  expect(await seatOf("Clay getter")).toBe("Greens");

  // Teach's right panel shows the seat too.
  await page.goto("/#/teach");
  await page.locator(".t-head").waitFor();
  if (!(await page.locator(".t-head").textContent()).includes("Test 3")) await page.keyboard.press("ArrowRight");
  await expect(page.locator(".t-head")).toContainText("Test 3");
  await expect(page.locator("#right-panel-body")).toContainText("Clay getter: ● Greens");

  // Numbered seats instead of colors.
  await page.goto("/#/settings/table-jobs");
  await section.getByLabel("Seats are named by").selectOption("numbers");
  await section.getByLabel("Seats at a table").selectOption("3");
  await expect(section).toContainText("Seat 1, Seat 2, Seat 3");
  await page.goto("/#/classes");
  await expect(box(page).locator("dt", { hasText: "Clay getter" }).locator("+ dd")).toContainText("Seat 3 at each table");
});

test("a class with assigned seats names who does a table job at each table", async ({ page }) => {
  await twoClasses(page);
  await page.evaluate(async () => {
    const j = await import("/src/data/jobs.js");
    const job = await j.addJob("Clay getter");
    await j.updateJob(job.id, { everyClass: true, perTable: true });
  });
  await page.goto("/#/classes");
  await expect(box(page)).toContainText("at each table");
  // No seating chart yet: just the seat.
  await expect(box(page).locator(".seat-who")).toHaveCount(0);
  await box(page).getByRole("button", { name: "Change jobs…" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Clay getter: seat").selectOption("Reds at each table");
  await dialog.getByRole("button", { name: "Save" }).click();

  // Setup → Seating charts.
  await page.goto("/#/settings/seating");
  const seating = page.locator("#seating");
  await expect(seating).toContainText("Students choose their seats");
  await seating.getByRole("button", { name: "Seating chart for Test 3" }).click();
  dialog = page.getByRole("dialog", { name: "Seating chart · Test 3" });
  await expect(dialog.getByLabel("Cy: table")).toBeHidden();
  await dialog.getByLabel("This class has assigned seats").check();
  await dialog.getByLabel("Cy: table").fill("2");
  await dialog.getByLabel("Cy: seat").selectOption("Red");
  await dialog.getByLabel("Dee: table").fill("1");
  await dialog.getByLabel("Dee: seat").selectOption("Red");
  await dialog.getByLabel("Eli: table").fill("1");
  await dialog.getByLabel("Eli: seat").selectOption("Red");
  await expect(dialog).toContainText("Same seat: Dee and Eli (Table 1, Red)");
  await dialog.getByLabel("Eli: seat").selectOption("Blue");
  await expect(dialog).not.toContainText("Same seat");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(seating).toContainText("Assigned seats · 3 of 3 placed");
  await page.goto("/#/classes");
  await expect(box(page).locator(".seat-who")).toHaveText(": Table 1 Dee, Table 2 Cy");

  // Turning assigned seats off keeps the chart but stops naming students.
  await page.goto("/#/settings/seating");
  await seating.getByRole("button", { name: "Seating chart for Test 3" }).click();
  dialog = page.getByRole("dialog", { name: "Seating chart · Test 3" });
  await dialog.getByLabel("This class has assigned seats").uncheck();
  await dialog.getByRole("button", { name: "Save" }).click();
  await page.goto("/#/classes");
  await expect(box(page).locator(".seat-who")).toHaveCount(0);
  await page.goto("/#/settings/seating");
  await seating.getByRole("button", { name: "Seating chart for Test 3" }).click();
  dialog = page.getByRole("dialog", { name: "Seating chart · Test 3" });
  await dialog.getByLabel("This class has assigned seats").check();
  await expect(dialog.getByLabel("Cy: table")).toHaveValue("2");
});

// Who does each job in each week: [{ jobName: "Ana, Ben" }], one per Monday.
const weeks = (page, classId, mondays) =>
  page.evaluate(async ({ classId, mondays }) => {
    const j = await import("/src/data/jobs.js");
    const cal = await import("/src/data/calendar.js");
    const c = await import("/src/data/classes.js");
    const data = { ...(await j.loadJobData()), students: await c.listStudents(classId) };
    const ctx = await cal.loadCalendarContext();
    return mondays.map((m) => Object.fromEntries(j.jobsFor(data, classId, m, cal.jobPeriods(classId, m, data.rotate, ctx)).rows.map((r) => [r.job.name, r.students.map((s) => s.name)])));
  }, { classId, mondays });

test("a class that meets every third week still gives everyone a job before anyone has a second", async ({ page }) => {
  await page.goto("/#/classes");
  const { classId } = await seedClass(page, { students: ["Ana", "Ben", "Cara", "Dev", "Eli", "Fay"] });
  const mondays = ["2026-09-07", "2026-09-28", "2026-10-19", "2026-11-09", "2026-11-30", "2026-12-21"];
  await page.evaluate(async ({ classId, mondays }) => {
    const sch = await import("/src/data/schedule.js");
    const j = await import("/src/data/jobs.js");
    const d = await import("/src/data/dates.js");
    await sch.saveScheduleSettings({ kind: "rotations", yearStart: "2026-09-07", yearEnd: "2027-06-10" });
    const p = await sch.savePeriod({ name: "Period 1", start: "08:00", end: "08:50" });
    const g = await sch.saveGroup({ name: "A", slots: [{ periodId: p.id, classId }] });
    for (const [i, m] of mondays.entries()) await sch.saveRotation({ number: i + 1, groupId: g.id, start: m, end: d.addDays(m, 4) });
    for (const name of ["Materials", "Cleanup"]) await j.updateJob((await j.addJob(name)).id, { everyClass: true });
  }, { classId, mondays });
  const got = await weeks(page, classId, mondays);
  const all = ["Ana", "Ben", "Cara", "Dev", "Eli", "Fay"];
  const names = (w) => Object.values(w).flat();
  expect(got.slice(0, 3).flatMap(names).sort()).toEqual(all);
  expect(got.slice(3).flatMap(names).sort()).toEqual(all);
  // The second time around, everyone does the other job.
  expect(got.flatMap((w) => w.Materials).sort()).toEqual(all);

  // A week set by hand counts: Fay and Eli went first, so they go last.
  await page.evaluate(async (classId) => {
    const j = await import("/src/data/jobs.js");
    const c = await import("/src/data/classes.js");
    const id = async (name) => (await c.listStudents(classId)).find((s) => s.name === name).id;
    const [a, b] = await j.listJobs();
    await j.saveJobWeek(classId, "2026-09-07", { [a.id]: [await id("Fay")], [b.id]: [await id("Eli")] });
  }, classId);
  const after = await weeks(page, classId, mondays.slice(0, 3));
  expect(after.flatMap(names).sort()).toEqual(all);
  expect(after[0]).toEqual({ Materials: ["Fay"], Cleanup: ["Eli"] });
});
