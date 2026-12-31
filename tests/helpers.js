// Steps many tests share. When a screen changes, fix the step here instead
// of in every spec. Find things the way a teacher sees them (role and
// visible label), and check saved data through the app's own modules.

import { expect } from "@playwright/test";

// The page's main heading (each page has one, sometimes visually hidden).
export const heading = (page) => page.getByRole("heading", { level: 1 });

// Undo, as the keyboard does it on this computer.
export const undoKey = process.platform === "darwin" ? "Meta+z" : "Control+z";

// A page tab in the header, by the name a teacher sees.
export const tab = (page, name) => page.getByRole("navigation", { name: "Main" }).getByRole("link", { name, exact: true });

// Open a page (by its route, like "classes" or "settings/appearance") and
// wait until it's showing, so the next key press goes to it.
export async function openPage(page, route) {
  await page.goto(`/#/${route}`);
  await waitForPage(page, route.split("/")[0]);
}

// Wait until the page at `path` is the one showing (its tab, or the Setup
// link, is marked current).
export async function waitForPage(page, path) {
  await expect(page.locator(`.app-header [data-path="${path}"]`).first()).toHaveAttribute("aria-current", "page");
}

// Save a class with students straight into the database (faster than
// typing them). Opens nothing: reload or open a page afterwards.
// Returns { classId, studentIds } with students in alphabetical order.
export async function seedClass(page, { name = "3A", grade = "3", students = ["Ana", "Ben", "Cara"], current = false } = {}) {
  return page.evaluate(
    async ({ name, grade, students, current }) => {
      const c = await import("/src/data/classes.js");
      const k = await c.saveClass({ name, grade });
      if (students.length) await c.addStudents(k.id, students);
      if (current) await c.setCurrentClassId(k.id);
      const list = (await c.listStudents(k.id)).sort((a, b) => a.name.localeCompare(b.name));
      return { classId: k.id, studentIds: list.map((s) => s.id) };
    },
    { name, grade, students, current },
  );
}

// Make a class by hand on the Students page with the New class box.
// Afterwards the class is open and "Add students" has the focus.
export async function addClassByHand(page, name, grade, room = "") {
  await page.keyboard.press("n");
  const dialog = page.getByRole("dialog", { name: "New class" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Grade level").selectOption({ label: grade });
  if (room) await dialog.getByLabel(/Room or note/).fill(room);
  await dialog.getByLabel("Name").press("Enter");
  await expect(dialog).toBeHidden();
  await expect(heading(page)).toHaveText(name);
}

// Make a folder on the Plans shelf with the New folder box. Afterwards its
// cover shows.
export async function addFolderByHand(page, title) {
  await page.keyboard.press("n");
  const dialog = page.getByRole("dialog", { name: "New folder" });
  await dialog.getByLabel("Folder name").fill(title);
  await dialog.getByLabel("Folder name").press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.locator(".plans-cover")).toBeVisible();
  await expect(page.locator("#u-title")).toHaveValue(title);
}

// Click a student in the open class's roster on the Students page.
export async function openStudent(page, name) {
  await page.locator(".roster").getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole("complementary", { name: "Student" })).toContainText(name);
}

// Simulate pasting text into the focused field (Chromium only: WebKit
// ignores simulated paste data).
export async function paste(page, text) {
  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.setData("text/plain", text);
    document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
}

// Class 3A (Ana, Ben, Cara) with one exit ticket, "Exit ticket: color",
// given on 2026-12-01, opened for grading in Grades.
export async function ticketToGrade(page) {
  await page.clock.install({ time: new Date("2026-12-03T09:00:00") });
  await page.goto("/#/grades");
  const { classId } = await seedClass(page);
  await page.evaluate(async (classId) => {
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const ticket = await w.createItem({ type: "exit-ticket", grade: "3" });
    await w.saveItem({ ...ticket, title: "Exit ticket: color" });
    await s.scheduleItem(ticket.id, [{ classId, date: "2026-12-01" }]);
  }, classId);
  await page.reload();
  await waitForPage(page, "grades");
  await page.getByRole("button", { name: /Exit ticket: color/ }).click();
  await expect(heading(page)).toHaveText("Exit ticket: color");
}

// Open a student full page on the Students page (double-click their name).
// Returns the page's main area (where the roster was).
export async function openStudentPage(page, name) {
  await page.locator(".roster").getByRole("button", { name: new RegExp(`^${name}`) }).dblclick();
  await expect(heading(page)).toHaveText(name);
  return page.getByRole("main");
}

// Swap the browser's print box for a catch: the last .print-area's text is
// kept in window.printed (read it with printedText).
export async function catchPrint(page) {
  await page.evaluate(() => {
    window.print = () => {
      window.printed = [...document.querySelectorAll(".print-area")].pop()?.innerText ?? "";
    };
  });
}
export const printedText = (page) => page.evaluate(() => window.printed ?? "");

// A folder's two windows, by their keys, from anywhere in the folder.
export async function openGoals(page) {
  await page.keyboard.press("Shift+G");
  await expect(page.getByRole("dialog", { name: /^Learning goals/ })).toBeVisible();
}
export async function openGrasps(page) {
  await page.keyboard.press("Shift+O");
  await expect(page.getByRole("dialog", { name: /^Overview/ })).toBeVisible();
}
// Setup → Storage → Manage storage…
export async function openManageStorage(page) {
  await page.goto("/#/settings/storage");
  await page.getByRole("region", { name: "Storage", exact: true }).getByRole("button", { name: "Manage storage…" }).click();
}
export async function closeWindow(page) {
  await page.getByRole("dialog").getByRole("button", { name: /^Done/ }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Closed but not yet gone, it still has the keyboard: the next key would be ignored.
  await expect(page.locator(".folder-window")).toHaveCount(0);
}

// On a folder's cover the grade is text; clicking it shows its menus
// (#u-grade and #u-grade-to) until something else is clicked.
export async function showGradeMenus(page) {
  await page.getByTitle("Change the grade level").click();
  await expect(page.locator("#u-grade")).toBeVisible();
}

// Just-added classwork in an open folder asks its quick questions in the
// right panel: answer them by clicking (what it covers is skipped).
export async function setUpClasswork(page, { type = "Lesson / work day", scoring = "Not graded" } = {}) {
  const panel = page.getByRole("complementary", { name: "Details" });
  await panel.getByRole("group", { name: "What type of classwork is it?" }).getByRole("button", { name: type }).click();
  const last = panel.getByRole("group", { name: "How is it graded?" });
  const skip = panel.getByRole("button", { name: /^Skip/ });
  await expect(last.or(skip)).toBeVisible();
  if (await skip.isVisible()) await skip.click();
  await last.getByRole("button", { name: scoring }).click();
  await expect(panel.locator("#i-type")).toBeVisible();
}
