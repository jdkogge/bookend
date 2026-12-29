import { test, expect } from "@playwright/test";
import path from "node:path";

const SETUP = path.join(import.meta.dirname, "fixtures", "sample-setup.json");
const dayPanel = (page) => page.getByRole("complementary", { name: "Day" });
const cellFor = (page, className, date) => page.locator(`.cal-cell[data-date="${date}"]`).filter({ has: page.getByRole("button", { name: new RegExp(`^${className},`) }) });

// SY27 sample schedule; a Coil pots unit (8 class days) for Test Class 06 from Nov 30.
async function withUnit(page) {
  await page.clock.install({ time: new Date("2026-12-01T09:00:00") });
  await page.goto("/#/settings");
  await page.locator('#backup input[type="file"]').setInputFiles(SETUP);
  await page.getByRole("button", { name: "Add setup" }).click();
  await expect(page.getByText(/Added 12 classes/)).toBeVisible();
  await page.evaluate(async () => {
    const c = await import("/src/data/classwork.js");
    const sg = await import("/src/data/scheduling.js");
    const cl = await import("/src/data/classes.js");
    const u = await c.createUnit({ grade: "5" });
    await c.saveUnit({ ...u, title: "Coil pots" });
    const a = await c.createItem({ unitId: u.id, startDay: 1, days: 1 });
    await c.saveItem({ ...a, title: "Intro" });
    const t = await c.createItem({ unitId: u.id, type: "exit-ticket", startDay: 2, days: 1 });
    await c.saveItem({ ...t, title: "What was hard?" });
    const b = await c.createItem({ unitId: u.id, type: "project-work", startDay: 3, days: 6 });
    await c.saveItem({ ...b, title: "Build the pot" });
    const k = (await cl.listClasses()).find((x) => x.name === "Test Class 06");
    await sg.scheduleUnit(u.id, [{ classId: k.id, date: "2026-11-30" }]);
  });
  await page.goto("/#/calendar");
  await expect(page.getByRole("heading", { name: "Week of Nov 30" })).toBeVisible();
}

test("the week shows each class in its period with its unit and classwork", async ({ page }) => {
  await withUnit(page);
  await expect(page.locator(".cal-title")).toContainText("Rotation 5");
  // Group B meets this rotation: four classes a day, one per period.
  await expect(page.locator('.cal-cell[data-date="2026-11-30"]')).toHaveCount(4);
  const mon = cellFor(page, "Test Class 06", "2026-11-30");
  await expect(mon).toContainText("Coil pots · day 1 of 8");
  await expect(mon).toContainText("Intro");
  await expect(cellFor(page, "Test Class 06", "2026-12-01")).toContainText("◆ What was hard?");
  await expect(cellFor(page, "Test Class 06", "2026-12-02")).toContainText("Build the pot (1/6)");
});

test("a pushed sub day shows on the calendar and moves the unit later", async ({ page }) => {
  await withUnit(page);
  await page.evaluate(async () => {
    const cl = await import("/src/data/classes.js");
    const ab = await import("/src/data/absences.js");
    const k = (await cl.listClasses()).find((x) => x.name === "Test Class 06");
    await ab.saveAbsence({ date: "2026-12-02", periodIds: [], note: "Out sick", effects: { [k.id]: "push" } });
  });
  const wed = cellFor(page, "Test Class 06", "2026-12-02");
  await expect(wed).toContainText("SUB · work waits");
  await expect(wed).toContainText("Coil pots · paused");
  await expect(cellFor(page, "Test Class 06", "2026-12-03")).toContainText("Build the pot (1/6)");
  await expect(page.locator(".cal-day-head").nth(2)).toContainText("Sub day");
});

test("a sub day can be edited right from the calendar", async ({ page }) => {
  await withUnit(page);
  await page.evaluate(async () => {
    const cl = await import("/src/data/classes.js");
    const ab = await import("/src/data/absences.js");
    const k = (await cl.listClasses()).find((x) => x.name === "Test Class 06");
    await ab.saveAbsence({ date: "2026-12-02", periodIds: [], note: "Out sick", effects: { [k.id]: "push" } });
  });
  const wed = cellFor(page, "Test Class 06", "2026-12-02");

  // From the SUB label in the cell: switch to "keep the plan".
  await wed.getByRole("button", { name: /Edit sub day/ }).click();
  let dialog = page.getByRole("dialog", { name: "Edit sub day" });
  await expect(dialog.getByLabel(/Note/)).toHaveValue("Out sick");
  await dialog.getByLabel("Classwork for Test Class 06").selectOption("keep");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(wed).toContainText("SUB · sub teaches");
  await expect(wed).toContainText("Build the pot (1/6)");

  // From the day's heading: delete it.
  await page.locator(".cal-day-head").nth(2).getByRole("button", { name: /Edit sub day/ }).click();
  dialog = page.getByRole("dialog", { name: "Edit sub day" });
  await dialog.getByRole("button", { name: "Delete sub day…" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete sub day" }).click();
  await expect(wed).not.toContainText("SUB");

  // From the day panel: add one, then the panel offers Edit.
  await page.getByRole("button", { name: "Test Class 06, Wed, Dec 2: open day" }).click();
  await dayPanel(page).getByRole("button", { name: "Sub day…" }).click();
  await page.getByRole("dialog", { name: "Add a sub day" }).getByRole("button", { name: "Add sub day" }).click();
  await expect(dayPanel(page).getByRole("button", { name: "Edit sub day…" })).toBeVisible();
});

test("navigate weeks, jump to today, and switch to month and back", async ({ page }) => {
  await withUnit(page);
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("heading", { name: "Week of Dec 7" })).toBeVisible();
  await page.keyboard.press("n"); // today ("now")
  await expect(page.getByRole("heading", { name: "Week of Nov 30" })).toBeVisible();
  await page.keyboard.press("v");
  await expect(page.getByRole("heading", { name: "December 2026" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Wed, Dec 2: open the week" })).toContainText("Coil pots");
  await page.getByRole("button", { name: "Mon, Dec 14: open the week" }).click();
  await expect(page.getByRole("heading", { name: "Week of Dec 14" })).toBeVisible();
  await page.keyboard.press("v");
  await expect(page.getByRole("heading", { name: "December 2026" })).toBeVisible();
  await expect.poll(() => page.evaluate(async () => (await import("/src/data/db.js")).getSetting("calendarView"))).toBe("month");
  await page.reload();
  await expect(page.getByRole("heading", { name: "December 2026" })).toBeVisible(); // remembered
});

test("the class filter narrows the calendar and is remembered", async ({ page }) => {
  await withUnit(page);
  const cells = page.locator('.cal-cell[data-date="2026-11-30"]');
  const choose = (name) => page.locator('[id^="cal-show-"]').filter({ hasText: name });
  const all = choose("All classes");
  await expect(all).toHaveAttribute("aria-pressed", "true");

  // A click shows only that class; ⌘-click (Ctrl) adds or hides one.
  await choose("Test Class 05").click();
  await expect(cells).toHaveCount(1);
  await choose("Test Class 06").click({ modifiers: ["ControlOrMeta"] });
  await expect(cells).toHaveCount(2);
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/db.js")).getSetting("calendarClasses"))?.length)).toBe(2); // saved
  await page.reload();
  await expect(cells).toHaveCount(2);
  await choose("Test Class 05").click({ modifiers: ["ControlOrMeta"] });
  await expect(cells).toHaveCount(1);

  // Shift-click takes a range from the last class clicked. The list is in
  // grade order: 08 (4th), 12 (4th, not meeting that day), then 06 (5th).
  await choose("Test Class 08").click();
  await expect(cells).toHaveCount(1);
  await choose("Test Class 06").click({ modifiers: ["Shift"] });
  await expect(cells).toHaveCount(2);
  await expect(page.locator('[id^="cal-show-"][aria-pressed="true"]')).toHaveText(["Test Class 08", "Test Class 12", "Test Class 06"]);

  // All classes shows everything; so does clicking the only class again.
  await all.click();
  await expect(cells).toHaveCount(4);
  await choose("Test Class 05").click();
  await expect(cells).toHaveCount(1);
  await choose("Test Class 05").click();
  await expect(cells).toHaveCount(4);
  await expect(all).toHaveAttribute("aria-pressed", "true");
});

test("a day note for one class, and a do-now added from the day", async ({ page }) => {
  await withUnit(page);
  await page.getByRole("button", { name: "Test Class 05, Thu, Dec 3: open day" }).click();
  await expect(dayPanel(page)).toContainText("Test Class 05");
  await dayPanel(page).getByLabel("Day note").fill("Slower today; skip glazing");
  await dayPanel(page).getByLabel("Day note").blur();
  await expect(cellFor(page, "Test Class 05", "2026-12-03")).toContainText("Slower today; skip glazing");

  await dayPanel(page).getByRole("button", { name: "+ Do-now…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Question/).fill("What is a coil?");
  await dialog.getByRole("button", { name: "Add" }).click();
  await expect(cellFor(page, "Test Class 05", "2026-12-03")).toContainText("◆ Do-now");
});

test("start a folder from a day, and drag classwork to another day for one class", async ({ page }) => {
  await withUnit(page);
  // Start Coil pots for Test Class 08 on Thursday.
  await page.getByRole("button", { name: "Test Class 08, Thu, Dec 3: open day" }).click();
  await dayPanel(page).getByRole("button", { name: "Start a folder here…" }).click();
  await page.getByRole("dialog").getByLabel(/Coil pots/).check();
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
  await expect(cellFor(page, "Test Class 08", "2026-12-03")).toContainText("Coil pots · day 1 of 8");

  // Drag Test Class 06's exit ticket from Tue to Wed: only that class changes.
  const ticket = cellFor(page, "Test Class 06", "2026-12-01").getByRole("button", { name: /What was hard\?/ });
  await ticket.dragTo(cellFor(page, "Test Class 06", "2026-12-02"));
  await expect(cellFor(page, "Test Class 06", "2026-12-02")).toContainText("◆ What was hard?");
  await expect(cellFor(page, "Test Class 06", "2026-12-01")).not.toContainText("What was hard?");
  await expect(cellFor(page, "Test Class 08", "2026-12-04")).toContainText("◆ What was hard?"); // unchanged for 08
});

test("selecting classwork shows it in the side panel, with Earlier/Later", async ({ page }) => {
  await withUnit(page);
  await cellFor(page, "Test Class 06", "2026-12-01").getByRole("button", { name: /What was hard\?/ }).click();
  await expect(dayPanel(page)).toContainText("Exit ticket");
  await expect(dayPanel(page)).toContainText("Coil pots");
  await dayPanel(page).getByRole("button", { name: "Later ›" }).click();
  await expect(cellFor(page, "Test Class 06", "2026-12-02")).toContainText("◆ What was hard?");
});
