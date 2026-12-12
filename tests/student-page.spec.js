import { test, expect } from "@playwright/test";
import { seedClass, openStudentPage, openPage, heading, catchPrint, printedText } from "./helpers.js";

// A student's full page on the Students tab: their notes (with tags, a
// time and What I did), filters, Setup → Note tags, and the printed log.

const status = (page) => page.locator(".toolbar-status");

async function setup(page, students = ["Ana", "Ben", "Cara"]) {
  await page.clock.install({ time: new Date("2026-12-03T09:00:00") });
  await page.goto("/#/classes");
  const ids = await seedClass(page, { students, current: true });
  await page.reload();
  return ids;
}

// Notes saved straight into the database (tags by starter name).
async function seedNotes(page, classId, studentId, notes) {
  await page.evaluate(
    async ({ classId, studentId, notes }) => {
      const n = await import("/src/data/student-notes.js");
      const t = await import("/src/data/note-tags.js");
      const tags = await t.listNoteTags();
      for (const note of notes) {
        await n.addNote({ classId, studentId, ...note, tags: (note.tags ?? []).map((name) => tags.find((x) => x.name === name).id) });
      }
    },
    { classId, studentId, notes },
  );
}

// The student remembered as open full page (null: none).
const pageSetting = (page) => page.evaluate(async () => (await (await import("/src/data/db.js")).getSetting("studentPage")) ?? null);

const savedNotes = (page, classId) =>
  page.evaluate(async (classId) => (await import("/src/data/student-notes.js")).listClassNotes(classId), classId);

test("full page: opens by double-click, Shift+Enter or ⤢; ↓ goes to the next student; remembered; Esc goes back", async ({ page }) => {
  const { studentIds } = await setup(page);
  const main = await openStudentPage(page, "Ana");
  await expect(main).toContainText("1 of 3");
  await expect(page.getByRole("button", { name: /^Print log/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Jobs/ })).toBeHidden();
  await expect(page.getByRole("complementary", { name: "Student" })).toBeHidden(); // the side panel is off

  // ↓ shows the next student full page; it's still open after a reload.
  await page.keyboard.press("ArrowDown");
  await expect(heading(page)).toHaveText("Ben");
  await expect(main).toContainText("2 of 3");
  await expect.poll(() => pageSetting(page)).toBe(studentIds[1]);
  await page.reload();
  await expect(heading(page)).toHaveText("Ben");

  // Shift+Enter again says it's open already.
  await page.keyboard.press("Shift+Enter");
  await expect(status(page)).toContainText("open full page already");

  // Esc goes back to the roster, with Ben still selected.
  await page.keyboard.press("Escape");
  await expect(heading(page)).toHaveText("3A");
  const ben = page.locator(".roster").getByRole("button", { name: /^Ben/ });
  await expect(ben).toHaveAttribute("aria-pressed", "true");
  await expect(ben).toBeFocused();
  await expect.poll(() => pageSetting(page)).toBeNull();
  await page.reload();
  await expect(heading(page)).toHaveText("3A");

  // Shift+Enter opens the selected student; ⤢ in the side panel does too.
  await page.locator(".roster").getByRole("button", { name: /^Cara/ }).click();
  await page.keyboard.press("Shift+Enter");
  await expect(heading(page)).toHaveText("Cara");
  await page.getByRole("button", { name: "Back to the roster" }).click();
  await page.getByRole("button", { name: "Open Cara full page" }).click();
  await expect(heading(page)).toHaveText("Cara");
});

test("notes on the full page: tags, time and What I did; filter by dates and tag; editing a note's tags is one Undo step", async ({ page }) => {
  const { classId } = await setup(page);
  const main = await openStudentPage(page, "Ana");
  const notes = main.getByRole("list", { name: "Notes" });

  // Shift+N goes to the new note box.
  await page.keyboard.press("Shift+N");
  const box = main.getByLabel("New note");
  await expect(box).toBeFocused();
  await box.fill("Threw clay");
  await main.getByLabel(/^What I did/).fill("Moved seat");
  await main.getByRole("group", { name: "Tags" }).getByRole("button", { name: "Off task" }).click();
  await main.getByLabel("Note date").fill("2026-11-20");
  await main.getByLabel("Note time").fill("10:15");
  await box.press("Enter");
  await expect(notes).toContainText("Threw clay");
  await expect(box).toHaveValue("");
  await expect(main.getByRole("group", { name: "Tags" }).getByRole("button", { name: "Off task" })).toHaveAttribute("aria-pressed", "false");

  await box.fill("Helped a friend");
  await main.getByRole("group", { name: "Tags" }).getByRole("button", { name: "Positive" }).click();
  await box.press("Enter");
  await expect(notes.locator(".note-text")).toHaveText(["Helped a friend", "Threw clay"]);
  await expect(notes).toContainText("10:15 AM");
  await expect(notes).toContainText("Did: Moved seat");

  const saved = await savedNotes(page, classId);
  const clay = saved.find((n) => n.text === "Threw clay");
  expect(clay).toMatchObject({ date: "2026-11-20", time: "10:15", did: "Moved seat", tags: ["starter-note-tag-2"] });
  expect(saved.find((n) => n.text === "Helped a friend")).toMatchObject({ date: "2026-12-03", tags: ["starter-note-tag-1"] });

  // Filters: a tag, then a date range.
  const count = main.getByRole("status").first(); // "· 2" by the Notes heading
  await expect(count).toHaveText("· 2");
  await main.getByLabel("Notes with the tag").selectOption({ label: "Off task" });
  await expect(notes.locator(".note-text")).toHaveText(["Threw clay"]);
  await expect(count).toHaveText("· 1 shown of 2");
  await main.getByLabel("Notes with the tag").selectOption({ label: "All tags" });
  await main.getByLabel("Notes from").fill("2026-12-01");
  await expect(notes.locator(".note-text")).toHaveText(["Helped a friend"]);
  await main.getByLabel("Notes to").fill("2026-12-02");
  await expect(notes).toContainText("No notes in this range.");
  await main.getByLabel("Notes from").fill("");
  await main.getByLabel("Notes to").fill("");
  await expect(count).toHaveText("· 2");

  // Edit a note's tags: Enter saves, Undo puts them back.
  await notes.getByText("Threw clay").click();
  await expect(main.getByLabel(/^Edit note from/)).toBeFocused();
  await notes.getByRole("group", { name: "Tags" }).getByRole("button", { name: "Unsafe" }).click();
  await main.getByLabel(/^Edit note from/).press("Enter");
  const clayNote = notes.locator(".note").filter({ hasText: "Threw clay" });
  await expect(clayNote.locator(".note-tags")).toHaveText(/Off task\s*Unsafe/);
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect(clayNote.locator(".note-tags")).toHaveText("Off task");
});

test("Setup → Note tags: five to start; add, rename, move; deleting asks first and takes the tag off notes", async ({ page }) => {
  const { classId, studentIds } = await setup(page);
  await seedNotes(page, classId, studentIds[0], [{ date: "2026-12-01", text: "Ran in the hall", tags: ["Off task"] }]);
  await openPage(page, "settings/note-tags");
  const section = page.getByRole("region", { name: "Note tags" });
  const names = () => section.getByRole("textbox").evaluateAll((boxes) => boxes.map((b) => b.value));
  await expect.poll(names).toEqual(["Positive", "Off task", "Disrupting others", "Unsafe", "Family contact", ""]);

  await section.getByLabel("New note tag").fill("Tardy");
  await section.getByLabel("New note tag").press("Enter");
  await expect(section.getByLabel("Note tag 6 name")).toHaveValue("Tardy");
  await section.getByLabel("Note tag 1 name").fill("Kind");
  await section.getByLabel("Note tag 1 name").press("Enter");
  await section.getByRole("button", { name: "Move Tardy up" }).click();
  await expect.poll(names).toEqual(["Kind", "Off task", "Disrupting others", "Unsafe", "Tardy", "Family contact", ""]);

  // Delete asks (starting on Cancel), says how many notes have it.
  await section.getByRole("button", { name: "Delete Off task" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("It’s on 1 note");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await dialog.getByRole("button", { name: "Delete note tag" }).click();
  await expect.poll(names).toEqual(["Kind", "Disrupting others", "Unsafe", "Tardy", "Family contact", ""]);
  expect((await savedNotes(page, classId))[0].tags).toEqual([]);

  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect.poll(names).toContain("Off task");
  expect((await savedNotes(page, classId))[0].tags).toEqual(["starter-note-tag-2"]);
});

test("Print log… prints the shown notes as a dated table, oldest first, with About when ticked", async ({ page }) => {
  const { classId, studentIds } = await setup(page);
  await seedNotes(page, classId, studentIds[0], [
    { date: "2026-11-02", time: "08:05", text: "Late to class", did: "Talked after class", tags: ["Off task"] },
    { date: "2026-12-02", time: "13:30", text: "Shared tools", tags: ["Positive"] },
  ]);
  await page.evaluate(async (id) => (await import("/src/data/student-notes.js")).saveAbout(id, "Sits near the door"), studentIds[0]);
  await catchPrint(page);

  // No notes: says so instead of opening the box.
  await openStudentPage(page, "Ben");
  await page.keyboard.press("Shift+P");
  await expect(status(page)).toContainText("No notes to print yet.");

  // The box starts from the page's filter.
  await page.keyboard.press("ArrowUp");
  await expect(heading(page)).toHaveText("Ana");
  await page.getByRole("main").getByLabel("Notes with the tag").selectOption({ label: "Off task" });
  await page.keyboard.press("Shift+P");
  const dialog = page.getByRole("dialog", { name: "Print notes log · Ana" });
  await expect(dialog.getByLabel("Tags")).toHaveValue("starter-note-tag-2");

  // A To date before From is caught.
  await dialog.getByLabel("Tags").selectOption({ label: "All tags" });
  await dialog.getByLabel("From").fill("2026-12-01");
  await dialog.getByLabel("To").fill("2026-11-01");
  await dialog.getByRole("button", { name: "Print…" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("The To date is before the From date.");

  await dialog.getByLabel("From").fill("2026-11-01");
  await dialog.getByLabel("To").fill("2026-12-31");
  await dialog.getByLabel("Include About (permanent notes)").check();
  await dialog.getByRole("button", { name: "Print…" }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => printedText(page)).toContain("Notes log · Ana");
  const text = await printedText(page);
  expect(text).toContain("3A · Nov 1 – Dec 31, 2026 · 2 notes");
  expect(text).toContain("Sits near the door");
  expect(text).toContain("8:05 AM");
  expect(text).toContain("Talked after class");
  expect(text.indexOf("Late to class")).toBeLessThan(text.indexOf("Shared tools"));
});
