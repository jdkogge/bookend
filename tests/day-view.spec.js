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
}

test("the Day view lists each class in bell order; its name opens Teach; the Class view has work, materials, jobs and check-ins", async ({ page }) => {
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
  // The Class view (until step 5): the question, materials, jobs, check-ins.
  await page.keyboard.press("c");
  await waitForPage(page, "calendar");
  await page.keyboard.press("v");
  const cv = page.locator(".class-view");
  await expect(cv.getByRole("heading", { level: 2 })).toHaveText("3A");
  await expect(cv).toContainText("class 1 of 2");
  await expect(cv.locator(".cv-work")).toContainText("What is slip?");
  const panel = page.locator(".cv-panel");
  await expect(panel.getByRole("checkbox", { name: "Index cards" })).toBeVisible();
  await expect(panel).toContainText(/Materials: \w+/);
  await expect(panel).toContainText("Ana (note: Talk about the broken pot; needs conversation)");
  await expect(panel).toContainText("Ben (missing: Ticket 1)");
  await expect(panel).toContainText("Cara (absent last time)");
  // Ticking a material here ticks it in Plans.
  await panel.getByRole("checkbox", { name: "Index cards" }).check();
  await expect
    .poll(() => page.evaluate(async () => (await (await import("/src/data/classwork.js")).listAllItems()).find((i) => i.title === "Ticket 2").materialsDone))
    .toEqual(["Index cards"]);
  // → next class today; at the last one it says why; Shift+→ its next meeting; Esc back to Day.
  await page.keyboard.press("ArrowRight");
  await expect(cv.getByRole("heading", { level: 2 })).toHaveText("4B");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".toolbar-status")).toContainText("That’s the last class today.");
  await page.keyboard.press("Shift+ArrowRight");
  await expect(cv).toContainText("Fri, Dec 4");
  await expect(cv.getByRole("heading", { level: 2 })).toHaveText("4B");
  await page.keyboard.press("Escape");
  await expect(it.getByRole("heading", { level: 2 })).toHaveText(/Friday, December 4/);
  await page.keyboard.press("n"); // today ("now")

  // → skips the weekend: Friday, then Monday.
  await page.keyboard.press("ArrowRight");
  await expect(it.getByRole("heading", { level: 2 })).toHaveText(/Friday/);
  await page.keyboard.press("ArrowRight");
  await expect(it.getByRole("heading", { level: 2 })).toHaveText(/Monday/);
  // V cycles on to Class (remembered), then back to Week.
  await page.keyboard.press("v");
  await expect(page.locator(".class-view")).toBeVisible();
  await expect.poll(() => page.evaluate(async () => (await import("/src/data/db.js")).getSetting("calendarView"))).toBe("class");
  await page.reload();
  await expect(page.locator(".class-view")).toBeVisible();
  await page.keyboard.press("v");
  await expect(page.locator(".cal-week")).toBeVisible();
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
  // The Week and Month views have their own buttons (V: Day → Class → Week → Month).
  await page.keyboard.press("v");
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

test("print: slides for each class, saved as PNGs", async ({ page }) => {
  await setup(page);
  // A table job, which every class gets (it takes no students), and a
  // learning target and objective on 3A's work.
  await page.evaluate(async () => {
    const j = await import("/src/data/jobs.js");
    const w = await import("/src/data/classwork.js");
    const clay = await j.addJob("Clay", { perTable: true });
    await j.updateJob(clay.id, { everyClass: true });
    const target = await w.saveTarget({ text: "I can join coils with slip" });
    const t2 = (await w.listAllItems()).find((i) => i.title === "Ticket 2");
    await w.saveItem({ ...t2, targetIds: [target.id] });
  });
  await page.reload();
  await expect(page.locator(".it-class")).toHaveCount(2);
  await page.keyboard.press("Shift+P");
  const dialog = page.getByRole("dialog", { name: "Print the day" });
  await dialog.getByRole("radio", { name: /Slides/ }).check();
  await expect(dialog.getByRole("radio", { name: /Full page/ })).toBeHidden();
  for (const name of ["Do-now", "Jobs", "Standards", "Objectives", "Learning targets", "The week ahead", "Exit ticket"]) await expect(dialog.getByRole("checkbox", { name })).toBeChecked();
  await dialog.getByRole("checkbox", { name: "Standards" }).uncheck();
  await dialog.getByRole("checkbox", { name: "Objectives" }).uncheck();
  await dialog.getByRole("button", { name: "Make slides…" }).click();
  const pic = page.getByRole("dialog", { name: "Slides" });
  // Both classes meet, so there's a class menu.
  await expect(pic.getByRole("combobox", { name: "Class" })).toBeVisible();
  await expect(pic.getByRole("region", { name: "Jobs" }).locator("img")).toHaveAttribute("alt", /Jobs for 3A, .*Materials: .*Clay: \w+s at each table/);
  await expect(pic.getByRole("region", { name: "Learning targets" }).locator("img")).toHaveAttribute("alt", /I can join coils with slip/);
  await expect(pic.getByRole("region", { name: "The week ahead" }).locator("img")).toHaveAttribute("alt", /Thu, Dec 3: Exit ticket: Ticket 2\. Fri, Dec 4: —/);
  await expect(pic.getByRole("region", { name: "Exit ticket" }).locator("img")).toHaveAttribute("alt", /Exit ticket for 3A, .*What is slip\?/);
  await expect(pic.getByRole("region", { name: "Do-now" })).toContainText("No do-now");
  await expect(pic.getByRole("region", { name: "Standards" })).toHaveCount(0);
  const download = page.waitForEvent("download");
  await pic.getByRole("region", { name: "Jobs" }).getByRole("button", { name: "Save" }).click();
  expect((await download).suggestedFilename()).toBe("Jobs 3A 2026-12-03.png");
  await pic.getByRole("combobox", { name: "Class" }).selectOption({ label: "4B" });
  await expect(pic.getByRole("region", { name: "Jobs" }).locator("img")).toHaveAttribute("alt", /Jobs for 4B/);
  await expect(pic.getByRole("region", { name: "Learning targets" })).toContainText("No learning targets");
  await pic.getByRole("button", { name: "Close" }).click();

  // The choice is remembered.
  await page.keyboard.press("Shift+P");
  await expect(dialog.getByRole("button", { name: "Make slides…" })).toBeVisible();
  await expect(dialog.getByRole("checkbox", { name: "Standards" })).not.toBeChecked();
});

test("print: pick the day's slips (do-nows, Feedback, exit tickets), one sheet each, with how many to copy", async ({ page, browserName }) => {
  await setup(page);
  // A do-now for both classes with a learning target, and Feedback for 3A; 4B has no students.
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const classes = await c.listClasses();
    const ca = classes.find((k) => k.name === "3A");
    const cb = classes.find((k) => k.name === "4B");
    await w.saveTarget({ id: "t-slip", text: "I can join coils with slip." });
    const d = await w.createItem({ type: "do-now", grade: "3" });
    await w.saveItem({ ...d, title: "Warm-up", prompt: "Draw a pot", targetIds: ["t-slip"] });
    await s.scheduleItem(d.id, [{ classId: ca.id, date: "2026-12-03" }, { classId: cb.id, date: "2026-12-03" }]);
    const f = await w.createItem({ type: "critique", grade: "3" });
    await w.saveItem({ ...f, title: "Pot partner feedback", targetIds: ["t-slip"] });
    await s.scheduleItem(f.id, [{ classId: ca.id, date: "2026-12-03" }]);
  });
  await page.reload();
  await page.evaluate(() => {
    window.print = () => {
      // The newest sheet (an earlier one stays until its cleanup).
      window.printed = [...document.querySelectorAll(".slips-print")].pop().outerHTML;
    };
  });
  await expect(page.locator("main")).toContainText("Pot partner feedback"); // drawn and ready for keys
  await page.keyboard.press("Shift+P");
  const dialog = page.getByRole("dialog", { name: "Print the day" });
  await dialog.getByRole("radio", { name: /Slips/ }).check();
  // Each slip with its count: 3A has 3 students, so 2 sheets (rounded up).
  const doNow = dialog.getByRole("checkbox", { name: /Do-now \/ warm-up: Draw a pot/ });
  await expect(doNow).toBeChecked();
  await expect(dialog.locator("label", { hasText: "Draw a pot" })).toContainText("2 classes, 3 students → 2 sheets");
  await expect(dialog.locator("label", { hasText: "Feedback: Pot partner feedback" })).toContainText("1 class, 3 students → 2 sheets");
  await expect(dialog).toContainText("tick one at a time");
  for (const box of await dialog.getByRole("checkbox", { name: /checklist/ }).all()) await box.uncheck();
  await dialog.getByRole("button", { name: "Print slips" }).click();
  let html = await page.evaluate(() => window.printed);
  // Do-now, Feedback, then the exit ticket: one sheet each, two slips on it.
  expect((html.match(/class="slip-page"/g) ?? []).length).toBe(3);
  expect((html.match(/class="slip( is-feedback)?"/g) ?? []).length).toBe(6);
  expect(html.indexOf("Draw a pot")).toBeLessThan(html.indexOf("Pot partner feedback"));
  expect(html.indexOf("Pot partner feedback")).toBeLessThan(html.indexOf("What is slip?"));
  expect(html).toContain("Learning target: I can join coils with slip.");
  for (const blank of ["Name", "Date", "Class", "Partner A", "Partner B", "Glow", "Grow", "Change"]) expect(html).toContain(`>${blank}<`);

  // Only the exit ticket, remembered as Slips.
  await page.keyboard.press("Shift+P");
  await expect(dialog.getByRole("radio", { name: /Slips/ })).toBeChecked();
  for (const box of await dialog.getByRole("checkbox", { name: /Draw a pot|Pot partner|checklist/ }).all()) await box.uncheck();
  await expect(dialog).toContainText("Copies box");
  await page.evaluate(() => (window.printed = ""));
  await dialog.getByRole("button", { name: "Print slips" }).click();
  await expect.poll(() => page.evaluate(() => (window.printed.match(/class="slip-page"/g) ?? []).length)).toBe(1);
  await expect.poll(() => page.evaluate(() => window.printed)).toContain("What is slip?");

  // As a PDF (Chromium only): exactly one page per sheet, none blank.
  if (browserName !== "chromium") return;
  // Wait for the printed sheets to be cleaned up, then lay this one out to print.
  await expect(page.locator(".slips-print")).toHaveCount(0);
  await page.evaluate((h) => {
    document.body.insertAdjacentHTML("beforeend", h);
    document.body.classList.add("printing");
  }, html);
  const pdf = (await page.pdf({ format: "Letter", preferCSSPageSize: true })).toString("latin1");
  expect((pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length).toBe(3);
});

test("print: success criteria checklist slips with the standard and boxes to tick", async ({ page, browserName }) => {
  await setup(page);
  // Ticket 2 (3A only) covers a standard with one linked target, plus a target with no standard.
  await page.evaluate(async () => {
    const w = await import("/src/data/classwork.js");
    const st = await import("/src/data/standards.js");
    await st.saveStandard({ id: "s-make", code: "VA:Cr1.1.3", text: "Elaborate on an imaginative idea." });
    await w.saveTarget({ id: "t-join", text: "I can join coils with slip.", standardIds: ["s-make"] });
    await w.saveTarget({ id: "t-smooth", text: "I can smooth the inside." });
    const t2 = (await w.listAllItems()).find((i) => i.title === "Ticket 2");
    await w.saveItem({ ...t2, standardIds: ["s-make"], targetIds: ["t-join", "t-smooth"] });
  });
  await page.reload();
  await page.evaluate(() => {
    window.print = () => (window.printed = [...document.querySelectorAll(".slips-print")].pop().outerHTML);
  });
  await page.keyboard.press("Shift+P");
  const dialog = page.getByRole("dialog", { name: "Print the day" });
  await dialog.getByRole("radio", { name: /Slips/ }).check();
  for (const box of await dialog.getByRole("checkbox", { name: /^(?!Learning target checklist)/ }).all()) await box.uncheck();
  await dialog.getByRole("button", { name: "Print slips" }).click();
  const html = await page.evaluate(() => window.printed);
  // Only 3A has standards or targets today: one sheet, two slips.
  expect((html.match(/class="slip-page"/g) ?? []).length).toBe(1);
  expect((html.match(/class="slip-box"/g) ?? []).length).toBe(4);
  expect(html).toContain("<b>VA:Cr1.1.3</b> Elaborate on an imaginative idea.");
  expect(html.indexOf("I can join coils with slip.")).toBeLessThan(html.indexOf("I can smooth the inside."));
  for (const blank of ["Name", "Date", "Class"]) expect(html).toContain(`>${blank}<`);


  // As a PDF (Chromium only): one page.
  if (browserName !== "chromium") return;
  await expect(page.locator(".slips-print")).toHaveCount(0);
  await page.evaluate((h) => {
    document.body.insertAdjacentHTML("beforeend", h);
    document.body.classList.add("printing");
  }, html);
  const pdf = await page.pdf({ format: "Letter", preferCSSPageSize: true, path: "test-results/criteria-slips.pdf" });
  expect((pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length).toBe(1);
});

test("print: no slips on a day without do-nows or exit tickets", async ({ page }) => {
  await setup(page);
  await expect(page.locator(".it-date")).toHaveText(/Thursday/); // loaded
  await page.keyboard.press("ArrowRight"); // a day with nothing planned
  await page.keyboard.press("Shift+P");
  const dialog = page.getByRole("dialog", { name: "Print the day" });
  await dialog.getByRole("radio", { name: /Slips/ }).check();
  await dialog.getByRole("button", { name: "Print slips" }).click();
  await expect(page.locator(".toolbar-status")).toContainText("Nothing to print as slips on this day");
});
