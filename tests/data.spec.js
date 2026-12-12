import { test, expect } from "@playwright/test";

const grid = (page) => page.getByRole("table", { name: "Class overview" });
const rows = (page) => grid(page).locator("tbody tr");
const summary = (page) => page.getByRole("complementary", { name: "Summary" });

// Class 3A (Ana, Ben, Cara) with two exit tickets (quick 0-4 scale), on
// Nov 10 and Dec 1, and a grading period Q2 from Nov 1. Class 4B is empty.
async function setup(page) {
  await page.clock.install({ time: new Date("2026-12-03T09:00:00") });
  await page.goto("/#/data");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const sc = await import("/src/data/scores.js");
    const sch = await import("/src/data/schedule.js");
    const k = await c.saveClass({ name: "3A", grade: "3" });
    await c.saveClass({ name: "4B", grade: "4" });
    await c.addStudents(k.id, ["Ana", "Ben", "Cara"]);
    const students = (await c.listStudents(k.id)).sort((a, b) => a.name.localeCompare(b.name));
    await sch.saveTerm({ name: "Q1", end: "2026-10-31" });
    await sch.saveTerm({ name: "Q2", end: "2027-01-22" });
    const grade = async (title, date, levels) => {
      const item = await w.createItem({ type: "exit-ticket", grade: "3" });
      await w.saveItem({ ...item, title });
      await s.scheduleItem(item.id, [{ classId: k.id, date }]);
      const saved = (await w.listAllItems()).find((i) => i.id === item.id);
      const scoring = sc.itemScoring(saved, []);
      for (const [i, level] of levels.entries()) {
        const st = students[i];
        const status = level === "M" ? "missing" : level === "A" ? "absent" : null;
        await sc.saveSubmission(
          { itemId: item.id, classId: k.id, studentId: st.id, status, scores: status ? {} : { quick: level } },
          { item: saved, scoring },
        );
      }
    };
    await grade("Ticket 1", "2026-10-20", [4, 2, 3]);
    await grade("Ticket 2", "2026-12-01", [3, "M", "A"]);
  });
  await page.reload();
  await expect(page.locator('[data-path="data"]').first()).toHaveAttribute("aria-current", "page");
}

test("D opens Data; the class overview shows each student's work and overall", async ({ page }) => {
  await page.goto("/#/calendar");
  await page.keyboard.press("d");
  await expect(page.locator('[data-path="data"]').first()).toHaveAttribute("aria-current", "page");
  await setup(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("3A");
  await expect(rows(page)).toHaveCount(3);
  // Ana 4/4 and 3/4 -> 7/8 = 88%. Ben 2/4 and missing (0/4) -> 25%.
  // Cara 3/4 and absent (doesn't count) -> 75%.
  await expect(rows(page).nth(0)).toContainText("88%");
  await expect(rows(page).nth(0)).toContainText("100%");
  await expect(rows(page).nth(1)).toContainText("25%");
  await expect(rows(page).nth(1)).toContainText("M");
  await expect(rows(page).nth(2)).toContainText("75%");
  await expect(rows(page).nth(2)).toContainText("A");
  await expect(grid(page).locator("tfoot")).toContainText("Class average");
  await expect(page.locator(".data-summary")).toContainText("1 missing · 1 absent");
});

test("the period narrows the work, and is remembered", async ({ page }) => {
  await setup(page);
  await expect(grid(page).locator("thead th")).toHaveCount(4); // Student, Overall, 2 tickets
  await page.getByLabel("Period").selectOption({ index: 2 }) // Whole year, Q1, Q2, Last 4 weeks;
  await expect(grid(page).locator("thead th")).toHaveCount(3);
  await expect(grid(page)).toContainText("Ticket 2");
  await expect(grid(page)).not.toContainText("Ticket 1");
  await page.reload();
  await expect(page.getByLabel("Period")).toHaveValue(/^term:/);
  await expect(grid(page)).not.toContainText("Ticket 1");
});

test("arrows pick students (their page and summary); Shift+arrows change class", async ({ page }) => {
  await setup(page);
  await page.keyboard.press("ArrowDown");
  await expect(summary(page)).toContainText("Ana");
  await expect(summary(page)).toContainText("88%");
  await page.keyboard.press("ArrowDown");
  await expect(summary(page)).toContainText("Ben");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ben");
  await page.keyboard.press("Escape");
  await expect(summary(page)).toContainText("Choose a student");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("4B");
  await expect(page.getByText("This class has no students yet.")).toBeVisible();
});

test("V cycles class, student, assignment, progress; arrows flip classwork and students", async ({ page }) => {
  await setup(page);
  const h1 = page.getByRole("heading", { level: 1 });
  await page.keyboard.press("v");
  await expect(h1).toHaveText("Ana"); // no one picked yet: the first student
  await page.keyboard.press("v");
  // The newest graded classwork: Ticket 2 (Ana 3, Ben missing, Cara absent).
  await expect(h1).toHaveText("Ticket 2");
  await expect(page.locator(".data-summary")).toContainText("Class average 75% · 1 of 3 scored · 1 missing · 1 absent");
  const spread = page.getByRole("list", { name: "Spread of scores" });
  await expect(spread.locator("li")).toHaveCount(5); // 4 to 0
  await expect(spread.locator("li").nth(1).locator(".standard-bar-label")).toHaveText("3");
  await expect(spread.locator("li").nth(1)).toContainText("1 student");
  await expect(page.getByRole("region", { name: "Missing and absent" })).toContainText("Ben · Missing");
  await expect(page.getByRole("region", { name: "Missing and absent" })).toContainText("Cara · Absent");
  const table = page.getByRole("table", { name: "Each student's score" });
  await expect(table.locator("tbody tr")).toHaveCount(3);
  await expect(table.locator("tbody tr").nth(0)).toContainText("3/4 · 75%");
  // ← the older ticket; at the start a message says why nothing moves.
  await page.keyboard.press("ArrowLeft");
  await expect(h1).toHaveText("Ticket 1");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText("This is the first graded classwork in this period.")).toBeVisible();
  // ↑/↓ pick students and the view stays.
  await page.keyboard.press("ArrowDown");
  await expect(h1).toHaveText("Ticket 1");
  await expect(summary(page)).toContainText("Ben");
  await expect(summary(page)).toContainText("2/4 · 50%");
  await expect(table.locator("tr.is-current")).toContainText("Ben");
  // Remembered; V again goes to Progress, then back to the class overview.
  await page.reload();
  await expect(h1).toHaveText("Ticket 2");
  await page.keyboard.press("v");
  await expect(page.locator("main")).toContainText("Whole year · Progress");
  await page.keyboard.press("v");
  await expect(grid(page)).toBeVisible();
  // A classwork name in the overview opens its Assignment view.
  await grid(page).getByRole("button", { name: /Ticket 1/ }).click();
  await expect(h1).toHaveText("Ticket 1");
});

test("assignment view: the average on each rubric criterion", async ({ page }) => {
  await setup(page);
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const sc = await import("/src/data/scores.js");
    const r = await import("/src/data/rubrics.js");
    const k = (await c.listClasses()).find((x) => x.name === "3A");
    const students = (await c.listStudents(k.id)).sort((a, b) => a.name.localeCompare(b.name));
    const scoring = r.rubricScoring();
    scoring.criteria = [r.newCriterion("Craft"), r.newCriterion("Ideas")];
    const item = await w.createItem({ type: "critique", grade: "3" });
    await w.saveItem({ ...item, title: "Pot critique", scoring });
    await s.scheduleItem(item.id, [{ classId: k.id, date: "2026-12-02" }]);
    const saved = (await w.listAllItems()).find((i) => i.id === item.id);
    const [craft, ideas] = scoring.criteria.map((x) => x.id);
    await sc.saveSubmission({ itemId: item.id, classId: k.id, studentId: students[0].id, status: null, scores: { [craft]: 2, [ideas]: 4 } }, { item: saved, scoring });
    await sc.saveSubmission({ itemId: item.id, classId: k.id, studentId: students[1].id, status: null, scores: { [craft]: 1 } }, { item: saved, scoring });
  });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("3A");
  await page.keyboard.press("ArrowRight"); // opens the Assignment view
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pot critique");
  const criteria = page.getByRole("list", { name: "Criteria" });
  await expect(criteria.locator("li").nth(0)).toContainText("Craft");
  await expect(criteria.locator("li").nth(0)).toContainText("1.5/4 · 2 scored");
  await expect(criteria.locator("li").nth(1)).toContainText("4/4 · 1 scored");
  // Ana 6/8 = 75% falls in 70–79%.
  await expect(page.getByRole("list", { name: "Spread of scores" }).locator("li", { hasText: "70–79%" })).toContainText("1 student");
  await expect(page.locator(".data-summary")).toContainText("1 of 3 scored · 2 not graded yet");
});

test("Shift+P prints the view on screen, as plain text", async ({ page }) => {
  await setup(page);
  // Instead of the browser's print box, keep what would print.
  await page.evaluate(() => {
    window.print = () => {
      const area = document.querySelector(".print-area.data-print");
      window.printed = { text: area?.textContent ?? "", classes: area?.className ?? "", buttons: area?.querySelectorAll("button, select").length ?? -1, landscape: [...document.querySelectorAll("style")].some((s) => s.textContent.includes("size: letter landscape")) };
    };
  });
  await expect(page.getByRole("button", { name: "Print…" })).toBeVisible();
  await page.keyboard.press("Shift+P");
  let printed = await page.evaluate(() => window.printed);
  expect(printed.classes).toContain("is-class");
  expect(printed.text).toContain("3A");
  expect(printed.text).toContain("Class average");
  expect(printed.text).toContain("Printed");
  expect(printed.buttons).toBe(0);
  expect(printed.landscape).toBe(true);
  // Afterwards the print copy is gone.
  await expect(page.locator(".print-area.data-print")).toHaveCount(0);
  // The Assignment view prints itself, upright.
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ticket 2");
  await page.keyboard.press("Shift+P");
  printed = await page.evaluate(() => window.printed);
  expect(printed.classes).toContain("is-assignment");
  expect(printed.text).toContain("Spread of scores");
  expect(printed.landscape).toBe(false);
});

test("a student's page: scores over time, by standard, flags and notes, missing", async ({ page }) => {
  await setup(page);
  // Link Ticket 1 to Anchor 1, and flag Ben's Ticket 1 with a note.
  await page.evaluate(async () => {
    const st = await import("/src/data/standards.js");
    const w = await import("/src/data/classwork.js");
    const db = await import("/src/data/db.js");
    await st.addBuiltInAnchors();
    const anchor1 = (await st.listStandards()).find((s) => s.code === "Anchor 1");
    const t1 = (await w.listAllItems()).find((i) => i.title === "Ticket 1");
    await w.saveItem({ ...t1, standardIds: [anchor1.id] });
    const students = await db.getAll("students");
    const ben = students.find((s) => s.name === "Ben");
    const sub = (await db.getAll("submissions")).find((s) => s.itemId === t1.id && s.studentId === ben.id);
    await db.put("submissions", { ...sub, flags: ["starter-flag-2"], note: "Mixed up warm and cool." });
  });
  await page.reload();
  await page.getByRole("list", { name: "Class and students" }).getByRole("button", { name: /^Ben/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ben");
  await expect(page.locator(".data-summary")).toContainText("Overall 25% · 1 of 2 graded · 1 missing");
  // The chart: one scored dot and one "missing" mark, each named.
  await expect(page.locator(".chart-point")).toHaveCount(2);
  await expect(page.locator(".chart-point").first()).toHaveAttribute("aria-label", /Ticket 1, .*: 50%/);
  await expect(page.locator(".chart-point").nth(1)).toHaveAttribute("aria-label", /Ticket 2, .*: missing/);
  // The same as a table, newest first.
  const scores = page.getByRole("table", { name: "Scores" }).locator("tbody tr");
  await expect(scores.nth(0)).toContainText("Missing");
  await expect(scores.nth(1)).toContainText("2/4 · 50%");
  // By standard.
  await expect(page.getByRole("list", { name: "Standards" })).toContainText("Anchor 1");
  await expect(page.getByRole("list", { name: "Standards" })).toContainText("50% · 1 piece");
  // Flags and notes, and missing.
  const notes = page.getByRole("region", { name: "Flags and notes" });
  await expect(notes).toContainText("Misconception");
  await expect(notes).toContainText("Mixed up warm and cool.");
  await expect(page.getByRole("region", { name: "Missing and absent" })).toContainText("Ticket 2 · Missing");
  // Esc goes back to the class.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("3A");
});

test("insights: slipping, missing in a row, often absent, hardest criteria, flags", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-03T09:00:00") });
  await page.goto("/#/data");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const sc = await import("/src/data/scores.js");
    const r = await import("/src/data/rubrics.js");
    const k = await c.saveClass({ name: "5C", grade: "5" });
    await c.addStudents(k.id, ["Dee", "Eve", "Fay", "Gil"]);
    const byName = Object.fromEntries((await c.listStudents(k.id)).map((x) => [x.name, x.id]));
    // Six exit tickets, Nov 2 to Nov 27. Each row: Dee, Eve, Fay, Gil.
    const levels = [
      [4, 4, "A", 3],
      [4, 3, 3, 3],
      [4, 3, "A", 3],
      [1, 3, 3, 3],
      [1, "M", 3, 3],
      [1, "M", 3, 3],
    ];
    for (const [n, row] of levels.entries()) {
      const item = await w.createItem({ type: "exit-ticket", grade: "5" });
      await w.saveItem({ ...item, title: `Ticket ${n + 1}` });
      await s.scheduleItem(item.id, [{ classId: k.id, date: `2026-11-${String(2 + n * 5).padStart(2, "0")}` }]);
      const saved = (await w.listAllItems()).find((i) => i.id === item.id);
      const scoring = sc.itemScoring(saved, []);
      for (const [i, v] of row.entries()) {
        const status = v === "M" ? "missing" : v === "A" ? "absent" : null;
        const name = ["Dee", "Eve", "Fay", "Gil"][i];
        const flags = name === "Dee" && n >= 4 ? ["starter-flag-2"] : [];
        await sc.saveSubmission({ itemId: item.id, classId: k.id, studentId: byName[name], status, scores: status ? {} : { quick: v }, flags }, { item: saved, scoring });
      }
    }
    // A critique where everyone struggles with Craft.
    const scoring = r.rubricScoring();
    scoring.criteria = [r.newCriterion("Craft"), r.newCriterion("Ideas")];
    const critique = await w.createItem({ type: "critique", grade: "5" });
    await w.saveItem({ ...critique, title: "Pot critique", scoring });
    await s.scheduleItem(critique.id, [{ classId: k.id, date: "2026-11-30" }]);
    const saved = (await w.listAllItems()).find((i) => i.id === critique.id);
    for (const name of ["Dee", "Fay", "Gil"]) {
      await sc.saveSubmission(
        { itemId: critique.id, classId: k.id, studentId: byName[name], status: null, scores: { [scoring.criteria[0].id]: 1, [scoring.criteria[1].id]: 4 } },
        { item: saved, scoring },
      );
    }
  });
  await page.reload();
  const insights = page.getByRole("region", { name: "Insights" });
  // Dee: 100, 100, 100 then 25, 25, 25 (and 63% on the critique) -> slipping.
  await expect(insights.getByRole("group", { name: "Slipping" })).toContainText("Dee");
  await expect(insights.getByRole("group", { name: "Slipping" })).not.toContainText("Gil");
  // Eve: the last two tickets missing (the critique isn't graded for her).
  const missing = insights.getByRole("group", { name: "Missing in a row" });
  await expect(missing).toContainText("Eve 2 missing in a row: Ticket 6, Ticket 5");
  await expect(missing).toContainText("Fay absent 2 times");
  const hardest = insights.getByRole("group", { name: "Hardest for the class" });
  await expect(hardest).toContainText("Craft in Pot critique · 25%");
  await expect(hardest.locator("li", { hasText: "Craft" })).toHaveAttribute("title", "Craft in Pot critique");
  // Show learning targets instead (none here); the choice is remembered.
  await hardest.getByLabel("Hardest for the class: show").selectOption("targets");
  await expect(hardest).toContainText("Nothing under");
  await page.reload();
  await expect(insights.getByLabel("Hardest for the class: show")).toHaveValue("targets");
  await insights.getByLabel("Hardest for the class: show").selectOption("classwork");
  const flags = insights.getByRole("group", { name: "Flags" });
  await expect(flags).toContainText("Misconception ×2");
  await expect(flags).toContainText("Most: Dee (2)");
  // A name goes to the student's page.
  await missing.getByRole("button", { name: "Eve" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Eve");
});

// ── Export ──

async function exportCsv(page, choose = async () => {}) {
  await page.keyboard.press("e");
  const dialog = page.getByRole("dialog", { name: "Export grades" });
  await expect(dialog).toBeVisible();
  await choose(dialog);
  const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Export CSV" }).click()]);
  const fs = await import("node:fs/promises");
  const text = (await fs.readFile(await download.path(), "utf8")).replace(/^﻿/, "");
  return { name: download.suggestedFilename(), lines: text.trim().split("\r\n") };
}

test("export: a grid of points with an Out of row, M and A", async ({ page }) => {
  await setup(page);
  const { name, lines } = await exportCsv(page, async (dialog) => {
    await expect(dialog.getByRole("status")).toContainText("1 class · 3 students · 2 pieces of work");
  });
  expect(name).toBe("grades-3a-2026-12-03.csv");
  expect(lines).toEqual(["Student,Ticket 1,Ticket 2", "Out of,4,4", "Ana,4,3", "Ben,2,M", "Cara,3,A"]);
  await expect(page.getByRole("dialog", { name: "Export grades" })).toHaveCount(0);
});

test("export: percent as a long list, remembered; several classes add a Class column", async ({ page }) => {
  await setup(page);
  let { lines } = await exportCsv(page, async (dialog) => {
    await dialog.getByRole("radio", { name: /^Percent/ }).check();
    await dialog.getByRole("radio", { name: /^Long list/ }).check();
  });
  expect(lines[0]).toBe("Student,Classwork,Due,Percent");
  expect(lines).toContain("Ana,Ticket 1,2026-10-20,100");
  expect(lines).toContain("Ben,Ticket 2,2026-12-01,M");
  expect(lines).toHaveLength(7);

  ({ lines } = await exportCsv(page, async (dialog) => {
    await expect(dialog.getByRole("radio", { name: /^Percent/ })).toBeChecked();
    await dialog.getByRole("radio", { name: /^Grid/ }).check();
    await dialog.getByLabel("4B").check();
    await expect(dialog.getByRole("status")).toContainText("2 classes");
  }));
  expect(lines[0]).toBe("Class,Student,Ticket 1,Ticket 2");
  expect(lines[1]).toBe(",Out of (%),100,100");
  expect(lines[2]).toBe("3A,Ana,100,75");
});

test("export: pick classwork, or a period", async ({ page }) => {
  await setup(page);
  let { lines } = await exportCsv(page, async (dialog) => {
    await dialog.getByLabel("Pick classwork").check();
    await expect(dialog.getByRole("button", { name: "Export CSV" })).toBeDisabled();
    await dialog.getByRole("group", { name: "Classwork to export" }).getByLabel(/Ticket 2/).check();
  });
  expect(lines[0]).toBe("Student,Ticket 2");
  ({ lines } = await exportCsv(page, async (dialog) => {
    await dialog.getByLabel("Period to export").selectOption({ index: 1 }); // Q1
  }));
  expect(lines[0]).toBe("Student,Ticket 1");
});
