import { test, expect } from "@playwright/test";
import { waitForPage } from "./helpers.js";

// Thursday Dec 3, 2026. Class 3A (period 1, 8:00) and 4B (period 2, 9:00)
// meet every day. 3A has a unit with materials and an exit ticket today;
// Ben was missing Ticket 1, Cara was absent on it, Ana has a check-in note.
async function setup(page) {
  await page.clock.install({ time: new Date("2026-12-03T07:00:00") });
  await page.goto("/#/calendar");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const sc = await import("/src/data/scores.js");
    const sch = await import("/src/data/schedule.js");
    const n = await import("/src/data/student-notes.js");
    const j = await import("/src/data/jobs.js");
    const db = await import("/src/data/db.js");
    await sch.saveScheduleSettings({ kind: "regular", yearStart: "2026-08-24", yearEnd: "2027-06-10" });
    const p1 = await sch.savePeriod({ name: "Period 1", start: "08:00", end: "08:50" });
    const p2 = await sch.savePeriod({ name: "Period 2", start: "09:00", end: "09:50" });
    const a = await c.saveClass({ name: "3A", grade: "3" });
    const b = await c.saveClass({ name: "4B", grade: "4" });
    await sch.saveGroup({ name: "Everyday", slots: [{ periodId: p1.id, classId: a.id }, { periodId: p2.id, classId: b.id }] });
    await c.addStudents(a.id, ["Ana", "Ben", "Cara"]);
    const st = (await c.listStudents(a.id)).sort((x, y) => x.name.localeCompare(y.name));
    const unit = await w.createUnit?.({ grade: "3" });
    if (unit) await w.saveUnit({ ...unit, title: "Coil pots", materials: "Clay, slip" });
    const t1 = await w.createItem({ type: "exit-ticket", grade: "3" });
    await w.saveItem({ ...t1, title: "Ticket 1" });
    await s.scheduleItem(t1.id, [{ classId: a.id, date: "2026-12-01" }]);
    const t2 = await w.createItem({ type: "exit-ticket", grade: "3" });
    await w.saveItem({ ...t2, title: "Ticket 2", prompt: "What is slip?", materials: "Index cards" });
    await s.scheduleItem(t2.id, [{ classId: a.id, date: "2026-12-03" }]);
    const saved = (await w.listAllItems()).find((i) => i.id === t1.id);
    const scoring = sc.itemScoring(saved, []);
    await sc.saveSubmission({ itemId: t1.id, classId: a.id, studentId: st[0].id, status: null, scores: { quick: 3 }, flags: ["starter-flag-1"] }, { item: saved, scoring });
    await sc.saveSubmission({ itemId: t1.id, classId: a.id, studentId: st[1].id, status: "missing", scores: {} }, { item: saved, scoring });
    await sc.saveSubmission({ itemId: t1.id, classId: a.id, studentId: st[2].id, status: "absent", scores: {} }, { item: saved, scoring });
    await n.addNote({ classId: a.id, studentId: st[0].id, date: "2026-12-02", text: "Talk about the broken pot", checkIn: true });
    const mat = await j.addJob("Materials");
    await j.updateJob(mat.id, { everyClass: true });
    await db.setSetting("calendarView", "day");
  });
  await page.reload();
  // Wait for the Day view to draw, so the app hears the first key pressed.
  await expect(page.locator(".itinerary").getByRole("heading", { level: 2 })).toBeVisible();
}

test("the Day view lists each class in bell order; its name opens Teach with its jobs and check-ins", async ({ page }) => {
  await setup(page);
  const it = page.locator(".itinerary");
  await expect(it.getByRole("heading", { level: 2 })).toHaveText(/Thursday, December 3/);
  const blocks = it.locator(".it-class");
  await expect(blocks).toHaveCount(2);
  const a = blocks.nth(0);
  await expect(a).toContainText("8:00–8:50");
  await expect(a).toContainText("3A");
  // On screen, a short line: classwork titles and a count to check in with.
  await expect(a).toContainText("Exit ticket: Ticket 2");
  await expect(a).toContainText("3 to check in");
  await expect(a).not.toContainText("Ben");
  await expect(blocks.nth(1)).toContainText("4B");
  await expect(blocks.nth(1)).toContainText("Nothing planned");

  // The class's name opens Teach on that class's day.
  await a.getByRole("button", { name: "3A" }).click();
  await waitForPage(page, "teach");
  await expect(page.locator(".t-head")).toContainText("3A · Period 1 · Thu, Dec 3");
  // Teach's right panel has the jobs and who to check in with (the Class view's, retired in step 5).
  const panel = page.locator(".t-panel");
  await expect(panel).toContainText(/Materials: \w+/);
  await expect(panel).toContainText("Ana (note: Talk about the broken pot; needs conversation)");
  await expect(panel).toContainText("Cara (absent last time)");
  await page.keyboard.press("c");
  await waitForPage(page, "calendar");

  // → skips the weekend: Friday, then Monday.
  await page.keyboard.press("ArrowRight");
  await expect(it.getByRole("heading", { level: 2 })).toHaveText(/Friday/);
  await page.keyboard.press("ArrowRight");
  await expect(it.getByRole("heading", { level: 2 })).toHaveText(/Monday/);
  // V cycles on to Week (remembered). A saved "class" (the retired Class view) opens the Day view.
  await page.keyboard.press("v");
  await expect(page.locator(".cal-week")).toBeVisible();
  await expect.poll(() => page.evaluate(async () => (await import("/src/data/db.js")).getSetting("calendarView"))).toBe("week");
  await page.evaluate(async () => (await import("/src/data/db.js")).setSetting("calendarView", "class"));
  await page.reload();
  await expect(it.getByRole("heading", { level: 2 })).toBeVisible();
});

test("print: full page or two days as half pages", async ({ page }) => {
  await setup(page);
  await page.evaluate(() => {
    window.print = () => {
      window.printed = document.querySelector(".itinerary-print").outerHTML;
    };
  });
  await page.keyboard.press("Shift+P");
  const dialog = page.getByRole("dialog", { name: "Print the day" });
  await dialog.getByRole("radio", { name: /Two days/ }).check();
  await dialog.getByRole("button", { name: "Print" }).click();
  const html = await page.evaluate(() => window.printed);
  expect(html).toContain("is-half");
  expect(html).toContain("Thursday");
  expect(html).toContain("Friday");
  expect((html.match(/it-page/g) ?? []).length).toBe(1);
});

test("print week and month: classes × days, landscape", async ({ page }) => {
  await setup(page);
  await page.evaluate(() => {
    window.print = () => {
      window.printed = [...document.querySelectorAll(".grid-print")].pop().outerHTML;
      window.landscape = [...document.head.querySelectorAll("style")].some((s) => s.textContent.includes("landscape"));
    };
  });
  // The week shown: classes down the side in bell order, Mon–Fri across.
  await page.keyboard.press("Shift+W");
  await expect.poll(() => page.evaluate(() => window.printed)).toContain("Week of Nov 30");
  let html = await page.evaluate(() => window.printed);
  expect(await page.evaluate(() => window.landscape)).toBe(true);
  expect(html).toContain("Week of Nov 30");
  expect(html.indexOf("3A")).toBeLessThan(html.indexOf("4B"));
  expect(html).toContain("Exit ticket</strong>: Ticket 2");
  expect((html.match(/<th scope="col"/g) ?? []).length).toBe(6);
  // The month, week by week (Nov 30 – Dec 28: five weeks), Nov 30 grayed.
  await page.evaluate(() => (window.printed = ""));
  await page.keyboard.press("Shift+M");
  await expect.poll(() => page.evaluate(() => window.printed)).toContain("December 2026");
  html = await page.evaluate(() => window.printed);
  expect((html.match(/class="gp-week"/g) ?? []).length).toBe(5);
  expect(html).toContain("gp-outside");
  // The Week and Month views have their own buttons (V: Day → Week → Month).
  await page.keyboard.press("v");
  await expect(page.getByRole("button", { name: "Print week…" })).toBeVisible();
  await page.keyboard.press("v");
  await expect(page.getByRole("button", { name: "Print month…" })).toBeVisible();
});

test("classwork is listed in class order (warm-up first, exit ticket last); receipt printing", async ({ page }) => {
  await setup(page);
  // A do-now added after the exit ticket still comes first.
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const a = (await c.listClasses()).find((k) => k.name === "3A");
    const d = await w.createItem({ type: "do-now", grade: "3" });
    await w.saveItem({ ...d, title: "Warm-up", prompt: "Draw a pot" });
    await s.scheduleItem(d.id, [{ classId: a.id, date: "2026-12-03" }]);
  });
  await expect(page.locator(".it-class").first()).toContainText("Do-now / warm-up: Warm-up · Exit ticket: Ticket 2");

  await page.evaluate(() => {
    window.print = () => {
      window.printed = document.querySelector(".itinerary-print").outerHTML;
      window.pageRule = [...document.querySelectorAll("style")].some((st) => st.textContent.includes("80mm"));
    };
  });
  await page.keyboard.press("Shift+P");
  const dialog = page.getByRole("dialog", { name: "Print the day" });
  await dialog.getByRole("radio", { name: /Receipt paper/ }).check();
  await dialog.getByRole("button", { name: "Print" }).click();
  const html = await page.evaluate(() => window.printed);
  expect(html).toContain("is-receipt");
  // The printed Roadmap still has everything, the do-now first.
  expect(html).toMatch(/Do-now \/ warm-up.*Draw a pot.*Exit ticket.*What is slip\?/s);
  expect(html).toContain("Ben");
  expect(html).toContain("Thursday");
  expect(html).not.toContain("Friday");
  expect(await page.evaluate(() => window.pageRule)).toBe(true);
});
