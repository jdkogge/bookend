import { test, expect } from "@playwright/test";
import { catchPrint, printedText, undoKey } from "./helpers.js";

// Data → Progress: a folder's class checks over time (PLANS-REWORK step 7).
//
// Thursday Dec 3, 2026. Class 3A (Ana, Ben, Cara); class 4B has no checks.
// Folder "Coil pots": objective "Build a coil pot" holds join (A); roll (B)
// is under no objective. Checks:
//   Dec 1  join 1/2/0 (33%)   roll 2/1/1 (50%)
//   Dec 3  join 3/0/0 (100%)  roll 1/1/2 (25%)
// An exit ticket "Coil ticket" on join, due Dec 2, scores 4, 2, 3 of 4 (75%).
// Folder "Slab boxes" has one older check (Nov 20).
async function setup(page) {
  await page.clock.install({ time: new Date("2026-12-03T09:00:00") });
  await page.goto("/#/data");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const sc = await import("/src/data/scores.js");
    const sch = await import("/src/data/schedule.js");
    const cc = await import("/src/data/class-checks.js");
    await sch.saveScheduleSettings({ kind: "regular", yearStart: "2026-08-24", yearEnd: "2027-06-10" });
    const k = await c.saveClass({ name: "3A", grade: "3" });
    await c.saveClass({ name: "4B", grade: "4" });
    await c.addStudents(k.id, ["Ana", "Ben", "Cara"]);
    const students = (await c.listStudents(k.id)).sort((a, b) => a.name.localeCompare(b.name));
    const roll = await w.saveTarget({ text: "I can roll an even coil." });
    const join = await w.saveTarget({ text: "I can join coils with slip." });
    const slab = await w.saveTarget({ text: "I can cut even slabs." });
    const u = await w.createUnit({ grade: "3" });
    await w.saveUnit({ ...u, title: "Coil pots", targetIds: [roll.id, join.id], objectives: [{ id: "o1", text: "Build a coil pot that stands on its own", targetIds: [join.id] }] });
    const u2 = await w.createUnit({ grade: "3" });
    await w.saveUnit({ ...u2, title: "Slab boxes", targetIds: [slab.id] });
    const row = (t, got, almost, notYet) => ({ targetId: t.id, text: t.text, got, almost, notYet });
    await cc.saveClassCheck({ classId: k.id, date: "2026-11-20", unitId: u2.id, rows: [row(slab, 2, 1, 0)] });
    await cc.saveClassCheck({ classId: k.id, date: "2026-12-01", unitId: u.id, rows: [row(join, 1, 2, 0), row(roll, 2, 1, 1)] });
    await cc.saveClassCheck({ classId: k.id, date: "2026-12-03", unitId: u.id, rows: [row(join, 3, 0, 0), row(roll, 1, 1, 2)] });
    const item = await w.createItem({ type: "exit-ticket", grade: "3", unitId: u.id, startDay: null });
    await w.saveItem({ ...item, title: "Coil ticket", targetIds: [join.id] });
    await s.scheduleItem(item.id, [{ classId: k.id, date: "2026-12-02" }]);
    const saved = (await w.listAllItems()).find((i) => i.id === item.id);
    const scoring = sc.itemScoring(saved, []);
    for (const [i, level] of [4, 2, 3].entries()) {
      await sc.saveSubmission({ itemId: item.id, classId: k.id, studentId: students[i].id, status: null, scores: { quick: level } }, { item: saved, scoring });
    }
  });
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("3A");
}

const main = (page) => page.getByRole("main");
const h1 = (page) => page.getByRole("heading", { level: 1 });
const status = (page) => page.locator(".toolbar-status");
const panel = (page) => page.getByRole("complementary", { name: "Summary" });
const series = (page) => page.locator(".progress-chart g.progress-series");
const keyEntry = (page, name) => page.locator(".progress-key-entry", { hasText: name });

// L opens Progress from another view.
async function openProgress(page) {
  await setup(page);
  await page.keyboard.press("l");
  await expect(h1(page)).toHaveText("Coil pots");
}

test("Progress: L opens it on the newest folder; a line per target, lettered once; what we did well and where we're growing", async ({ page }) => {
  await openProgress(page);
  await expect(main(page)).toContainText("3A · Whole year · Progress · 2 class checks, Dec 1–Dec 3");
  // The tree: the objective, then targets under no objective.
  const tree = page.locator(".progress-tree");
  await expect(tree.locator(".progress-group")).toHaveText(["Build a coil pot that stands on its own", "Other targets"]);
  await expect(tree.locator(".progress-kids li")).toHaveText([/I can join coils with slip.\s*A/, /I can roll an even coil.\s*B/]);
  // Two lines, each named once by its letter; hands under each date.
  await expect(series(page)).toHaveCount(2);
  await expect(page.locator(".progress-name text")).toHaveText(["A", "B"]);
  await expect(page.locator(".progress-x")).toHaveText(["Dec 14 hands", "Dec 34 hands"]);
  await expect(page.locator(".progress-chart")).toHaveAttribute("aria-label", /A, I can join coils with slip.: 33% to 100%; B, I can roll an even coil.: 50% to 25%/);
  await expect(page.locator(".progress-chart .progress-dot title").first()).toHaveText("A · Dec 3 · 3 of 3 hands said Got it (100%)");
  await expect(main(page)).toContainText("Hand counts can be off");
  // Right panel: newest check on each target.
  await expect(panel(page).getByRole("region", { name: "What we did well" })).toContainText(/I can join coils with slip.\s*100%\s*up from 33%/);
  await expect(panel(page).getByRole("region", { name: "Where we’re growing" })).toContainText(/I can roll an even coil.\s*25%\s*down from 50%/);
  // ↓ is for students, not here.
  await page.keyboard.press("ArrowDown");
  await expect(status(page)).toContainText("The Progress view is for the whole class.");
});

test("Progress: click a target and press Backspace to delete its hand counts; a reworded one goes, the rest stay; Undo", async ({ page }) => {
  await openProgress(page);
  // An older wording, no longer on the folder, counted on its own on Nov 30
  // and beside the others on Dec 1.
  await page.evaluate(async () => {
    const cc = await import("/src/data/class-checks.js");
    const check = (await cc.listClassChecks()).find((c) => c.date === "2026-12-01");
    const old = { targetId: "gone", text: "I can stick coils together.", got: 1, almost: 1, notYet: 1 };
    await cc.saveClassCheck({ ...check, rows: [...check.rows, old] });
    await cc.saveClassCheck({ classId: check.classId, date: "2026-11-30", unitId: check.unitId, rows: [old] });
  });
  await expect(series(page)).toHaveCount(3);
  const tree = page.getByRole("list", { name: "Learning goals" });
  await expect(tree.getByRole("checkbox")).toHaveCount(0);

  // Nothing picked: it says what to do.
  await page.keyboard.press("Backspace");
  await expect(status(page)).toContainText("Click a target in the list on the left first");

  const oldRow = tree.locator("[data-series]", { hasText: "I can stick coils together." });
  await oldRow.locator(".progress-row").click();
  await page.keyboard.press("Backspace");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("I can stick coils together.");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Backspace");
  await expect(oldRow).toHaveCount(0);
  await expect(series(page)).toHaveCount(2);
  // Nov 30 held nothing else, so it goes; Dec 1 keeps its other counts.
  await expect(page.locator(".progress-x")).toHaveText(["Dec 14 hands", "Dec 34 hands"]);
  await page.keyboard.press(undoKey);
  await expect(series(page)).toHaveCount(3);
  await expect(page.locator(".progress-x")).toHaveCount(3);

  // By level too, and with the row's ×.
  await page.keyboard.press("l");
  await oldRow.hover();
  await oldRow.getByRole("button", { name: /Delete the hand counts/ }).click();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(oldRow).toHaveCount(0);
  await expect(main(page)).toContainText("2 targets added together");
});

test("Progress: hover highlights a line; click keeps it (remembered); Esc lets go, then goes to the class overview", async ({ page }) => {
  await openProgress(page);
  const chart = page.locator(".progress-chart");
  await keyEntry(page, "I can roll").hover();
  await expect(chart).toHaveClass(/has-highlight/);
  await expect(page.locator(".is-on[data-series]").first()).toContainText("I can roll");
  await page.mouse.move(0, 0);
  await expect(chart).not.toHaveClass(/has-highlight/);

  await keyEntry(page, "I can join").click();
  await page.mouse.move(0, 0);
  await expect(keyEntry(page, "I can join")).toHaveAttribute("aria-pressed", "true");
  await expect(chart).toHaveClass(/has-highlight/);
  await expect(series(page).nth(0)).toHaveClass(/is-on/);
  await page.reload();
  await expect(keyEntry(page, "I can join")).toHaveAttribute("aria-pressed", "true");
  await expect(series(page).nth(0)).toHaveClass(/is-on/);

  await page.keyboard.press("Escape");
  await expect(keyEntry(page, "I can join")).toHaveAttribute("aria-pressed", "false");
  await expect(chart).not.toHaveClass(/has-highlight/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("table", { name: "Class overview" })).toBeVisible();
});

test("Progress: I adds graded work as squares on its due date; L for lines by level, where I says why not", async ({ page }) => {
  await openProgress(page);
  await page.keyboard.press("i");
  await expect(page.getByRole("checkbox", { name: /Include graded work/ })).toBeChecked();
  await expect(page.locator(".progress-mark")).toHaveCount(1);
  await expect(page.locator(".progress-mark title")).toHaveText("A · Coil ticket, due Dec 2: class average 75%");
  await expect(page.locator(".progress-x text").filter({ hasText: /^Dec/ })).toHaveText(["Dec 1", "Dec 2", "Dec 3"]);
  await expect(main(page)).toContainText("■ graded work (class average)");
  await expect(panel(page)).toContainText("graded work 75%");

  // The two Lines buttons are the same width.
  const widths = await page.locator(".progress-modes button").evaluateAll((all) => all.map((b) => b.offsetWidth));
  expect(widths[0]).toBe(widths[1]);

  // By level: Got it / Almost / Not yet, the ticked targets added together.
  await page.keyboard.press("l");
  await expect(page.getByRole("button", { name: "By level" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".progress-word")).toHaveText([/^Got it/, /^Almost/, /^Not yet/]);
  await expect(page.locator(".progress-mark")).toHaveCount(0);
  await expect(main(page)).toContainText("2 targets added together");
  const firstGot = page.locator('g[data-series="got"] .progress-dot title').first();
  await expect(firstGot).toHaveText("Got it · Dec 1 · 43% of the hands"); // 3 of 7
  await expect(page.getByRole("checkbox", { name: /Include graded work/ })).toBeDisabled();
  await page.keyboard.press("i");
  await expect(status(page)).toContainText("Graded work has no Got it / Almost / Not yet.");

  // L again: back to lines by target, with the graded work still on.
  await page.keyboard.press("l");
  await expect(page.getByRole("button", { name: "By target" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".progress-mark")).toHaveCount(1);
});

test("Progress: ←/→ flip folders (newest first); another class with no checks says how to take one; Shift+P prints with the lists", async ({ page }) => {
  await openProgress(page);
  await expect(page.locator("#data-progress-folder option")).toHaveText(["Coil pots · 2 checks", "Slab boxes · 1 check"]);
  await page.keyboard.press("ArrowLeft");
  await expect(status(page)).toHaveText("This is the first folder in the list.");
  await page.keyboard.press("ArrowRight");
  await expect(h1(page)).toHaveText("Slab boxes");
  await expect(page.locator(".progress-name text")).toHaveText(["A"]);
  await page.keyboard.press("ArrowRight");
  await expect(status(page)).toHaveText("This is the last folder in the list.");
  // The folder is saved in the background: wait for it before reloading.
  const slabId = await page.evaluate(async () => (await (await import("/src/data/classwork.js")).listUnits()).find((u) => u.title === "Slab boxes")?.id);
  await expect.poll(() => page.evaluate(async () => (await (await import("/src/data/db.js")).getSetting("dataProgress"))?.unitId)).toBe(slabId);
  await page.reload();
  await expect(h1(page)).toHaveText("Slab boxes");
  await page.locator("#data-progress-folder").selectOption({ label: "Coil pots · 2 checks" });
  await expect(h1(page)).toHaveText("Coil pots");

  await catchPrint(page);
  await page.keyboard.press("Shift+P");
  await expect.poll(() => printedText(page)).toContain("What we did well");
  expect(await printedText(page)).toContain("Coil pots");

  await page.keyboard.press("Shift+ArrowDown");
  await expect(h1(page)).toHaveText("4B");
  await expect(main(page)).toContainText("No class checks in this period.");
  await page.keyboard.press("ArrowRight");
  await expect(status(page)).toContainText("No class checks in this period.");
});

test("Progress: × deletes a day's class check from the graph, Delete all the rest; Undo brings them back", async ({ page }) => {
  await openProgress(page);
  const list = page.getByRole("list", { name: "Class checks" });
  await expect(list.locator("li")).toHaveText([/Dec 3/, /Dec 1/]);
  await list.getByRole("button", { name: "Delete the class check on Dec 1" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(list.locator("li")).toHaveCount(1);
  await expect(page.locator(".progress-x")).toHaveText(["Dec 34 hands"]);
  await page.keyboard.press(undoKey);
  await expect(list.locator("li")).toHaveCount(2);
  await page.getByRole("button", { name: "Delete all 2…" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  // The folder leaves the list; the other folder's check stays.
  await expect(h1(page)).toHaveText("Slab boxes");
});
