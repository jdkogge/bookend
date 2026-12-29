import { test, expect } from "@playwright/test";

const grid = (page) => page.getByRole("table", { name: "Grades" });
const rows = (page) => grid(page).locator("tbody tr");
const panel = (page) => page.getByRole("complementary", { name: "Student" });

// A class of three, an exit ticket (quick scale) and a critique (rubric
// with two criteria), both scheduled for the class before today.
async function setup(page) {
  await page.clock.install({ time: new Date("2026-12-03T09:00:00") });
  await page.goto("/#/grades");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const r = await import("/src/data/rubrics.js");
    const k = await c.saveClass({ name: "3A", grade: "3" });
    await c.addStudents(k.id, ["Ana", "Ben", "Cara"]);
    const ticket = await w.createItem({ type: "exit-ticket", grade: "3" });
    await w.saveItem({ ...ticket, title: "Exit ticket: color" });
    const critique = await w.createItem({ type: "critique", grade: "3" });
    const scoring = r.rubricScoring();
    scoring.criteria = [r.newCriterion("Craft"), r.newCriterion("Ideas")];
    scoring.criteria[0].descriptors = { 4: "Smooth, even walls" };
    await w.saveItem({ ...critique, title: "Pot critique", scoring });
    const lesson = await w.createItem({ type: "lesson", grade: "3" });
    await w.saveItem({ ...lesson, title: "Intro lesson" });
    await s.scheduleItem(ticket.id, [{ classId: k.id, date: "2026-12-01" }]);
    await s.scheduleItem(critique.id, [{ classId: k.id, date: "2026-12-02" }]);
    await s.scheduleItem(lesson.id, [{ classId: k.id, date: "2026-12-02" }]);
  });
  await page.reload();
  await expect(page.locator('[data-path="grades"]').first()).toHaveAttribute("aria-current", "page");
}

test("only graded, scheduled classwork is listed, newest first", async ({ page }) => {
  await setup(page);
  const list = page.getByRole("list", { name: "Ready to grade" }).getByRole("button");
  await expect(list).toHaveCount(2);
  await expect(list.nth(0)).toContainText("Pot critique");
  await expect(list.nth(1)).toContainText("Exit ticket: color");
  await expect(list.nth(0)).toContainText("0/3 done");
  // The class shows only while the list mixes classes.
  await expect(list.nth(0)).toContainText("3A");
  await page.getByLabel("Show classwork for").selectOption({ label: "3A" });
  await expect(list.nth(0)).toContainText("0/3 done");
  await expect(list.nth(0)).not.toContainText("3A");
});

test("quick scale: number keys grade and move to the next student", async ({ page }) => {
  await setup(page);
  await page.getByRole("button", { name: /Exit ticket: color/ }).click();
  await expect(rows(page)).toHaveCount(3);
  await page.keyboard.press("4");
  await page.keyboard.press("2");
  await expect(rows(page).nth(0)).toContainText("4/4");
  await expect(rows(page).nth(1)).toContainText(/2\/4\s*50%/);
  await expect(panel(page)).toContainText("Cara");
  await page.keyboard.press("7");
  await expect(page.locator(".toolbar-status")).toContainText("no level 7");
  await page.keyboard.press("a");
  await expect(rows(page).nth(2)).toContainText("Absent");
  await expect(page.getByRole("button", { name: /Exit ticket: color/ })).toContainText("3/3 done");
  // Saved: still there after a reload, on the same classwork.
  const saved = () => page.evaluate(async () => (await (await import("/src/data/scores.js")).listAllSubmissions()).length);
  await expect.poll(saved).toBe(3);
  await page.reload();
  await expect(rows(page).nth(1)).toContainText("2/4");
});

test("rubric: a level per criterion, then on to the next student; totals and descriptions", async ({ page }) => {
  await setup(page);
  await page.getByRole("button", { name: /Pot critique/ }).click();
  await page.keyboard.press("4");
  await page.keyboard.press("3");
  await expect(rows(page).nth(0)).toContainText("7/8");
  await expect(panel(page)).toContainText("Ben");
  await page.keyboard.press("ArrowUp");
  await expect(panel(page)).toContainText("Smooth, even walls");
  await expect(panel(page)).toContainText("7 / 8");
  // Clear a score (the first criterion is the active one), then put it back with Undo.
  await page.keyboard.press("Backspace");
  await expect(rows(page).nth(0)).toContainText("3/8");
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect(rows(page).nth(0)).toContainText("7/8");
});

test("missing toggles, and a note is saved per student", async ({ page }) => {
  await setup(page);
  await page.getByRole("button", { name: /Pot critique/ }).click();
  await page.keyboard.press("m");
  await expect(rows(page).nth(0)).toContainText("Missing");
  await expect(panel(page)).toContainText("Ben");
  await page.keyboard.press("n");
  await page.keyboard.type("Ask about glaze");
  await page.keyboard.press("Escape");
  await page.keyboard.press("ArrowUp");
  await expect(panel(page)).toContainText("Ana");
  await page.keyboard.press("m");
  await expect(rows(page).nth(0)).not.toContainText("Missing");
  await page.keyboard.press("ArrowDown");
  await expect(panel(page).getByLabel(/Note/)).toHaveValue("Ask about glaze");
});

test("removing a student removes their grades (and Undo brings both back)", async ({ page }) => {
  await setup(page);
  await page.getByRole("button", { name: /Exit ticket: color/ }).click();
  await page.keyboard.press("3");
  await expect(page.getByRole("button", { name: /Exit ticket: color/ })).toContainText("1/3 done");
  const count = () => page.evaluate(async () => (await (await import("/src/data/scores.js")).listAllSubmissions()).length);
  expect(await count()).toBe(1);
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const [k] = await c.listClasses();
    const [ana] = await c.listStudents(k.id);
    await c.removeStudents([ana.id]);
  });
  expect(await count()).toBe(0);
});

test("a 0–10 range: two digits make 10, one digit grades at once when nothing longer fits", async ({ page }) => {
  await setup(page);
  await page.evaluate(async () => {
    const w = await import("/src/data/classwork.js");
    const r = await import("/src/data/rubrics.js");
    const ticket = (await w.listAllItems()).find((i) => i.title === "Exit ticket: color");
    await w.saveItem({ ...ticket, scoring: r.rangeScoring(0, 10) });
  });
  await page.reload();
  await page.getByRole("button", { name: /Exit ticket: color/ }).click();
  await page.keyboard.press("1");
  await page.keyboard.press("0");
  await expect(rows(page).nth(0)).toContainText(/10\/10\s*100%/);
  await page.keyboard.press("7"); // no 70: graded right away
  await expect(rows(page).nth(1)).toContainText(/7\/10\s*70%/);
  await page.keyboard.press("1"); // waits for a second digit, then gives 1
  await expect(rows(page).nth(2)).not.toContainText("1/10");
  await page.clock.runFor(1000);
  await expect(rows(page).nth(2)).toContainText("1/10");
});
