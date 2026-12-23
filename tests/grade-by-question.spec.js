import { test, expect } from "@playwright/test";
import { openPage, seedClass, waitForPage, heading, undoKey } from "./helpers.js";
import { makePdf } from "./fixtures/make-pdf.js";

// Grading an assessment by question (step 7 of the translation and
// assessments plan). Made-up class and questions.

const q = (id, kind, text, points, extra = {}) => ({ id, kind, text, points, areaId: null, level: null, ...extra });
const QUESTIONS = [
  q("q1", "choice", "Which cone is mid-fire?", 1, { choices: [{ id: "c1", text: "Cone 04", right: false }, { id: "c2", text: "Cone 6", right: true }] }),
  q("q2", "matching", "Match each word to its meaning.", 3, {
    pairs: [{ id: "p1", text: "slip", match: "liquid clay" }, { id: "p2", text: "score", match: "scratch lines" }, { id: "p3", text: "wedge", match: "knead" }],
    extras: [],
  }),
  q("q3", "extended", "Describe how you made your pot.", 10, { sample: "Pinched, then coiled.", lines: 30 }),
];

// A class of three and an assessment scored by question, given on Tuesday.
async function assessmentToGrade(page) {
  await page.clock.install({ time: new Date("2026-12-03T09:00:00") });
  await page.goto("/#/grades");
  const { classId, studentIds } = await seedClass(page);
  const itemId = await page.evaluate(async ({ classId, questions }) => {
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const quiz = await w.createItem({ type: "quiz", grade: "3" });
    await w.saveItem({ ...quiz, title: "Clay quiz", questions, scoring: { kind: "questions", before: null } });
    await s.scheduleItem(quiz.id, [{ classId, date: "2026-12-01" }]);
    return quiz.id;
  }, { classId, questions: QUESTIONS });
  await page.reload();
  await waitForPage(page, "grades");
  await page.getByRole("button", { name: /Clay quiz/ }).click();
  await expect(heading(page)).toHaveText("Clay quiz");
  return { classId, studentIds, itemId };
}
const panel = (page) => page.getByRole("complementary", { name: "Student" });
const status = (page) => page.locator(".toolbar-status");
const scoresOf = (page, itemId, studentId) =>
  page.evaluate(async ({ itemId, studentId }) => {
    const { getAll } = await import("/src/data/db.js");
    return (await getAll("submissions")).find((s) => s.itemId === itemId && s.studentId === studentId)?.scores ?? null;
  }, { itemId, studentId });

test("By question in the Scoring menu: points from the questions; switching back brings the rubric back", async ({ page }) => {
  await openPage(page, "classwork");
  const id = await page.evaluate(async (questions) => {
    const w = await import("/src/data/classwork.js");
    const { setSetting } = await import("/src/data/db.js");
    const unit = await w.createUnit({ grade: "3" });
    await w.saveUnit({ ...unit, title: "Pots" });
    const quiz = await w.createItem({ unitId: unit.id, type: "quiz", title: "Clay quiz" });
    await w.saveItem({ ...quiz, questions });
    await setSetting("classworkSelection", { unitId: unit.id, itemId: quiz.id, level: "open" });
    return quiz.id;
  }, QUESTIONS);
  await page.reload();
  const menu = page.locator("#i-scoring");
  const scoring = () => page.evaluate(async (id) => (await (await import("/src/data/classwork.js")).getItem(id)).scoring, id);
  await menu.selectOption("rubric");
  await expect.poll(async () => (await scoring())?.kind).toBe("rubric");
  const rubric = await scoring();
  await menu.selectOption("questions");
  await expect(page.locator(".scoring-summary")).toHaveText("By question · 3 questions · up to 14 points");
  await expect.poll(async () => (await scoring())?.kind).toBe("questions");
  await page.keyboard.press("e");
  await expect(status(page)).toContainText("scored by question");
  await menu.selectOption("rubric");
  await expect.poll(async () => (await scoring())?.criteria?.[0]?.id).toBe(rubric.criteria[0].id);
  // Only assessments offer it.
  await page.locator("#i-type").selectOption("project-work");
  await expect(menu.locator('option[value="questions"]')).toHaveCount(0);
});

test("grade by question in the roster: points, full points, the key, totals", async ({ page }) => {
  const { itemId, studentIds } = await assessmentToGrade(page);
  await expect(page.getByRole("columnheader", { name: "3" })).toHaveAttribute("title", /Describe how you made your pot\. \(10 points\)/);
  await expect(panel(page)).toContainText("Key: B. Cone 6");
  await page.keyboard.press("k"); // full points, then question 2
  await expect(panel(page)).toContainText(/Key: 1 [A-C] · 2 [A-C] · 3 [A-C]/);
  await page.keyboard.press("5");
  await expect(status(page)).toContainText("Question 2 is worth 3 points");
  await page.keyboard.press("2");
  await page.keyboard.press("1");
  await page.keyboard.press("0"); // 10, then the next student
  await expect(panel(page).getByRole("heading", { name: "Ben" })).toBeVisible();
  const ana = page.getByRole("table", { name: "Grades" }).locator("tbody tr").first();
  await expect(ana).toContainText("13/14");
  await expect(ana).toContainText("93%");
  await expect.poll(() => scoresOf(page, itemId, studentIds[0])).toEqual({ q1: 1, q2: 2, q3: 10 });
  // The chosen score's button is pressed (filled with the accent color).
  await page.keyboard.press("ArrowUp");
  await panel(page).getByRole("button", { name: /^Question 1:/ }).click();
  await expect(panel(page).getByRole("button", { name: "1 ✓" })).toHaveAttribute("aria-pressed", "true");
});

test("the marker on the scan: where the question was printed; it turns the page and can be moved", async ({ page }) => {
  const { itemId, classId, studentIds } = await assessmentToGrade(page);
  // Print the student copy: where each question lands is kept.
  const spots = await page.evaluate(async (itemId) => {
    window.print = () => {};
    const w = await import("/src/data/classwork.js");
    const { printQuiz } = await import("/src/views/parts/quiz-print.js");
    const { loadPrintLanguage } = await import("/src/views/parts/print-language.js");
    await printQuiz(await w.getItem(itemId), { what: "student", boxes: true, tr: await loadPrintLanguage("") });
    return (await w.getItem(itemId)).printLayout.spots;
  }, itemId);
  expect(spots.q1.page).toBe(0);
  expect(spots.q3.page).toBe(1);
  expect(spots.q2.y).toBeGreaterThan(spots.q1.y);
  // Scans: two pages each for Ana and Ben.
  await page.keyboard.press("u");
  const dialog = page.getByRole("dialog", { name: /Add scans/ });
  await dialog.locator('input[type="file"]').setInputFiles([{ name: "stack.pdf", mimeType: "application/pdf", buffer: makePdf(["Ana 1", "Ana 2", "Ben 1", "Ben 2"]) }]);
  await expect(dialog).toBeHidden();
  await page.evaluate(async ({ itemId, classId, studentIds }) => {
    const s = await import("/src/data/scans.js");
    const scan = await s.getScan(itemId, classId);
    const who = [studentIds[0], studentIds[0], studentIds[1], studentIds[1]];
    await s.saveScan({ ...scan, pages: scan.pages.map((p, i) => ({ ...p, studentId: who[i] })) });
  }, { itemId, classId, studentIds });
  await page.reload();
  await page.getByRole("button", { name: /Clay quiz/ }).click();
  const marker = page.locator(".page-marker");
  const info = page.locator(".page-info");
  await page.getByRole("list", { name: "Pages" }).getByRole("button").first().click();
  await expect(marker).toBeVisible();
  await expect(marker).toHaveText("▸ 1");
  await page.keyboard.press("k");
  await page.keyboard.press("3"); // question 3 is on the second page
  await expect(info).toContainText("Page 2 of 4");
  await expect(marker).toHaveText("▸ 3");
  // Moved with the keys: saved as one step, for every student.
  await page.keyboard.press("Alt+ArrowDown");
  await page.keyboard.press("Alt+ArrowDown");
  const y = () => page.evaluate(async (itemId) => (await (await import("/src/data/classwork.js")).getItem(itemId)).printLayout.spots.q3.y, itemId);
  await expect.poll(y).toBeCloseTo(spots.q3.y + 0.01, 4);
  await page.keyboard.press(undoKey);
  await expect.poll(y).toBeCloseTo(spots.q3.y, 4);
});

test("a test made elsewhere: Q, then a click places each question's marker, kept for every student", async ({ page }) => {
  const { itemId, classId, studentIds } = await assessmentToGrade(page);
  await page.keyboard.press("u");
  const dialog = page.getByRole("dialog", { name: /Add scans/ });
  await dialog.locator('input[type="file"]').setInputFiles([{ name: "stack.pdf", mimeType: "application/pdf", buffer: makePdf(["Ana 1", "Ana 2", "Ben 1", "Ben 2"]) }]);
  await expect(dialog).toBeHidden();
  await page.evaluate(async ({ itemId, classId, studentIds }) => {
    const s = await import("/src/data/scans.js");
    const scan = await s.getScan(itemId, classId);
    const who = [studentIds[0], studentIds[0], studentIds[1], studentIds[1]];
    await s.saveScan({ ...scan, pages: scan.pages.map((p, i) => ({ ...p, studentId: who[i] })) });
  }, { itemId, classId, studentIds });
  await page.reload();
  await page.getByRole("button", { name: /Clay quiz/ }).click();
  const marker = page.locator(".page-marker");
  const info = page.locator(".page-info");
  const canvas = page.locator(".page-canvas");
  // Measured and clicked at once (the page may still be settling its size).
  const clickAt = (share) =>
    canvas.evaluate((el, share) => {
      const r = el.getBoundingClientRect();
      el.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height * share }));
    }, share);
  const spots = () => page.evaluate(async (itemId) => (await (await import("/src/data/classwork.js")).getItem(itemId)).printLayout?.spots ?? null, itemId);
  await page.getByRole("list", { name: "Pages" }).getByRole("button").first().click();
  // No marker until placed.
  await page.keyboard.press("Alt+ArrowDown");
  await expect(status(page)).toContainText("No marker for this question yet");
  await page.keyboard.press("q");
  await expect(page.locator(".place-note")).toContainText("Click where question 1 is");
  await clickAt(0.2);
  await expect(marker).toHaveText("▸ 1");
  await expect(page.locator(".place-note")).toContainText("Click where question 2 is");
  await clickAt(0.6);
  await expect(marker).toHaveText("▸ 2");
  // Question 3 is on the second page.
  await page.keyboard.press("ArrowRight");
  await expect(info).toContainText("Page 2 of 4");
  await clickAt(0.3);
  await expect(page.locator(".place-note")).toBeHidden(); // the last question: done
  await expect.poll(async () => {
    const s = await spots();
    return s && [s.q1.page, Math.round(s.q1.y * 10), s.q2.page, Math.round(s.q2.y * 10), s.q3.page, Math.round(s.q3.y * 10)];
  }).toEqual([0, 2, 0, 6, 1, 3]);
  // Ben's pages get the same spots.
  await page.getByRole("list", { name: "Pages" }).getByRole("button").nth(2).click();
  await page.keyboard.press("ArrowDown");
  await expect(marker).toHaveText("▸ 2");
  // One Undo step per marker.
  await page.keyboard.press(undoKey);
  await expect.poll(async () => (await spots())?.q3 ?? null).toBeNull();
  // Esc stops placing.
  await page.keyboard.press("q");
  await expect(page.locator(".place-note")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".place-note")).toBeHidden();
});

test("by question counts toward each content area's learning target", async ({ page }) => {
  await openPage(page, "data");
  const result = await page.evaluate(async () => {
    const { standardScores } = await import("/src/data/insights.js");
    const item = {
      id: "i1",
      type: "quiz",
      targetIds: ["own"],
      standardIds: [],
      scoring: { kind: "questions", before: null },
      blueprint: { areas: [{ id: "a1", name: "Glazing", targetIds: ["glaze"], counts: {} }] },
      questions: [
        { id: "q1", kind: "true-false", text: "", points: 1, areaId: "a1" },
        { id: "q2", kind: "true-false", text: "", points: 3, areaId: "a1" },
        { id: "q3", kind: "short", text: "", points: 10, areaId: null },
      ],
    };
    const data = { targets: [{ id: "glaze", text: "Glaze", standardIds: [] }, { id: "own", text: "Own", standardIds: [] }], standards: [] };
    const results = [{ percent: 50, rawPercent: 50, sub: { scores: { q1: 1, q2: 0, q3: 5 } }, task: { key: "k", item } }];
    return Object.fromEntries(standardScores(data, results).targets.map((t) => [t.target.id, t.percent]));
  });
  expect(result).toEqual({ glaze: 25, own: 50 });
});

test("Data: an assessment by question, by content area and by level of thinking; O puts most missed first", async ({ page }) => {
  await page.goto("/#/data");
  const { classId, studentIds } = await seedClass(page);
  await page.evaluate(async ({ classId, studentIds, questions }) => {
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const sc = await import("/src/data/scores.js");
    const quiz = await w.createItem({ type: "quiz", grade: "3" });
    const blueprint = { areas: [{ id: "a1", name: "Firing", targetIds: [], counts: {} }, { id: "a2", name: "Joining", targetIds: [], counts: {} }] };
    const qs = [
      { ...questions[0], areaId: "a1", level: "remember" },
      { ...questions[1], areaId: "a2", level: "apply" },
      { ...questions[2], areaId: "a2", level: null },
    ];
    await w.saveItem({ ...quiz, title: "Clay quiz", questions: qs, blueprint, scoring: { kind: "questions", before: null } });
    await s.scheduleItem(quiz.id, [{ classId, date: "2026-12-01" }]);
    const saved = (await w.listAllItems()).find((i) => i.id === quiz.id);
    const scoring = sc.itemScoring(saved, []);
    const save = (i, scores, status = null) => sc.saveSubmission({ itemId: quiz.id, classId, studentId: studentIds[i], status, scores }, { item: saved, scoring });
    await save(0, { q1: 1, q2: 3, q3: 5 });
    await save(1, { q1: 1, q2: 1, q3: 10 });
    await save(2, {}, "missing");
  }, { classId, studentIds, questions: QUESTIONS });
  await page.reload();
  await expect(heading(page)).toHaveText("3A");
  await page.keyboard.press("ArrowRight"); // the Assignment view
  await expect(heading(page)).toHaveText("Clay quiz");

  // Each question: the share of its points the class earned (missing doesn't count).
  const rows = page.getByRole("list", { name: "Questions" }).locator("li");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("1. Which cone is mid-fire?");
  await expect(rows.nth(0)).toContainText("100% · avg 1/1");
  await expect(rows.nth(1)).toContainText("67% · avg 2/3");
  await expect(rows.nth(2)).toContainText("75% · avg 7.5/10");

  // O: most missed first, and back.
  await page.keyboard.press("o");
  await expect(page.getByRole("button", { name: "Most missed first" })).toHaveAttribute("aria-pressed", "true");
  await expect(rows.nth(0)).toContainText("2. Match each word");
  await expect(rows.nth(2)).toContainText("1. Which cone");
  await page.getByRole("button", { name: "As written" }).click();
  await expect(rows.nth(0)).toContainText("1. Which cone");

  // By content area: (3 + 5 + 1 + 10) of 26 points = 73%.
  const areas = page.getByRole("list", { name: "Content areas" }).locator("li");
  await expect(areas).toHaveCount(2);
  await expect(areas.nth(0)).toContainText("Firing question 1");
  await expect(areas.nth(0)).toContainText("100% · 1 question");
  await expect(areas.nth(1)).toContainText("Joining questions 2, 3");
  await expect(areas.nth(1)).toContainText("73% · 2 questions");

  // By level of thinking: Analyze has no questions, so it's left out.
  const levels = page.getByRole("list", { name: "Levels of thinking" }).locator("li");
  await expect(levels).toHaveText([/Remember \/ understand.*100% · 1 question/, /Apply.*67% · 1 question/, /No level.*75% · 1 question/]);

  // Every student: a column per question.
  const table = page.getByRole("table", { name: "Each student's score" });
  await expect(table.locator("thead th")).toHaveText(["Student", "Score", "Question 1", "Question 2", "Question 3", "Flags"]);
  await expect(table.locator("tbody tr").nth(1).locator("td")).toHaveText(["12/14 · 86%", "1", "1", "10", ""]);
});

test("Q says why it can't place markers: not by question, not on the scans, no questions", async ({ page }) => {
  const { classId } = await assessmentToGrade(page);
  await page.keyboard.press("q");
  await expect(status(page)).toContainText("Question markers go on the scans");
  await page.evaluate(async (classId) => {
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const project = await w.createItem({ type: "project-work", grade: "3" });
    await w.saveItem({ ...project, title: "Coil pot" });
    const empty = await w.createItem({ type: "quiz", grade: "3" });
    await w.saveItem({ ...empty, title: "Glaze quiz", questions: [], scoring: { kind: "questions", before: null } });
    for (const id of [project.id, empty.id]) await s.scheduleItem(id, [{ classId, date: "2026-12-02" }]);
  }, classId);
  await page.reload();
  await page.getByRole("button", { name: /Coil pot/ }).click();
  await page.keyboard.press("q");
  await expect(status(page)).toContainText("Question markers are for assessments scored by question");
  await page.getByRole("button", { name: /Glaze quiz/ }).click();
  await page.keyboard.press("q");
  await expect(status(page)).toContainText("no questions yet");
});
