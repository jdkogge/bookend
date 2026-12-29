import { test, expect } from "@playwright/test";
import { openPage, seedClass, undoKey, closeWindow } from "./helpers.js";

// Replies: checking in the part of a family slip that families send back.

const replies = (page) => page.getByRole("dialog", { name: /^Replies/ });
const count = (page) => replies(page).locator(".folder-window-head");
const check = (page, name) => replies(page).getByRole("checkbox", { name });
const words = (page, who) => replies(page).getByRole("searchbox", { name: `${who}: what they wrote` });
const notes = (page) =>
  page.evaluate(async () => {
    const db = await import("/src/data/db.js");
    const names = new Map((await db.getAll("students")).map((s) => [s.id, s.name]));
    return (await db.getAll("studentNotes")).map((n) => ({ who: names.get(n.studentId), text: n.text, tags: n.tags, checkIn: n.checkIn })).sort((a, b) => a.who.localeCompare(b.who));
  });

async function setup(page) {
  await openPage(page, "classwork");
  await seedClass(page, { name: "4A", students: ["Zoe"] });
  const { classId } = await seedClass(page, { name: "5B", grade: "5" });
  await page.evaluate(async (classId) => {
    const w = await import("/src/data/classwork.js");
    const s = await import("/src/data/scheduling.js");
    const { setSetting } = await import("/src/data/db.js");
    const unit = await w.createUnit({ title: "Getting around", grade: "5" });
    await s.scheduleUnit(unit.id, [{ classId, date: "2026-12-01" }]);
    await setSetting("classworkSelection", { unitId: unit.id, level: "cover" });
  }, classId);
  await page.reload();
  await expect(page.locator("#u-title")).toHaveValue("Getting around");
}

test("check in replies: each is one note, changed and undone from here", async ({ page }) => {
  await setup(page);
  await page.locator("#cover-replies").click();
  // It starts on the class the folder is scheduled for.
  await expect(count(page)).toContainText("0 of 3 back");
  await expect(check(page, "Ana: came back")).toBeFocused();

  await check(page, "Ana: We talked about this work.").check();
  await expect(check(page, "Ana: came back")).toBeChecked();
  await words(page, "Ana").fill("Her uncle drives a bus");
  await words(page, "Ana").press("Enter");
  await expect(words(page, "Ben")).toBeFocused();
  await check(page, "Ben: check-in reminder").check();
  await expect(count(page)).toContainText("2 of 3 back");
  await expect.poll(() => notes(page)).toEqual([
    { who: "Ana", text: "Family slip back: Getting around\n✓ We talked about this work.\n“Her uncle drives a bus”", tags: ["starter-note-tag-5"], checkIn: false },
    { who: "Ben", text: "Family slip back: Getting around", tags: ["starter-note-tag-5"], checkIn: true },
  ]);

  // Not back after all: its note goes; Undo brings it back.
  await check(page, "Ana: came back").uncheck();
  await expect(words(page, "Ana")).toHaveValue("");
  await expect(count(page)).toContainText("1 of 3 back");
  await page.keyboard.press(undoKey);
  await expect(words(page, "Ana")).toHaveValue("Her uncle drives a bus");

  // Words still being typed are saved on the way out, and it all shows again.
  await words(page, "Cara").fill("Thank you");
  await page.keyboard.press("Escape");
  await expect(page.locator(".folder-window")).toHaveCount(0);
  await page.keyboard.press("r");
  await expect(count(page)).toContainText("3 of 3 back");
  await expect(words(page, "Cara")).toHaveValue("Thank you");
});

test("what the teacher adds to the note stays when the reply changes; a reworded box keeps its column", async ({ page }) => {
  await setup(page);
  await page.keyboard.press("r");
  await check(page, "Ana: Please contact me.").check();
  await expect.poll(async () => (await notes(page)).length).toBe(1);
  await closeWindow(page);
  await page.evaluate(async () => {
    const db = await import("/src/data/db.js");
    const f = await import("/src/data/family-slip.js");
    const [n] = await db.getAll("studentNotes");
    await db.put("studentNotes", { ...n, text: `${n.text}\nCalled on Tuesday.` });
    await f.saveFamilySlipSettings({ ...(await f.familySlipSettings()), replies: "We looked at it." });
  });
  await page.keyboard.press("r");
  await expect(check(page, "Ana: Please contact me.")).toBeChecked();
  await check(page, "Ana: We looked at it.").check();
  await expect.poll(async () => (await notes(page))[0].text).toBe("Family slip back: Getting around\n✓ Please contact me.\n✓ We looked at it.\nCalled on Tuesday.");
});

test("from the Family slip window, on its class; arrow keys; not in student view", async ({ page }) => {
  await setup(page);
  await page.keyboard.press("Shift+F");
  const slip = page.getByRole("dialog", { name: /^Family slip/ });
  await slip.getByLabel("Names").selectOption({ label: "4A" });
  await slip.getByRole("button", { name: /^Replies/ }).click();
  await expect(count(page)).toContainText("0 of 1 back");
  await replies(page).getByLabel("Class").selectOption({ label: "5B" });
  await expect(count(page)).toContainText("0 of 3 back");
  await check(page, "Ana: came back").focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await expect(check(page, "Ben: We talked about this work.")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(count(page)).toContainText("1 of 3 back");
  // Undo works in here, and the slip's window is still there after.
  await page.keyboard.press(undoKey);
  await expect(count(page)).toContainText("0 of 3 back");
  await page.keyboard.press("Escape");
  await expect(replies(page)).toBeHidden();
  await expect(slip).toBeVisible();
  // The slip's own Undo still works.
  await slip.getByRole("textbox", { name: "Message" }).fill("Maps");
  await slip.getByRole("textbox", { name: "Message" }).blur();
  await page.keyboard.press(undoKey);
  await expect(slip.getByRole("textbox", { name: "Message" })).toHaveValue("");
  await closeWindow(page);

  await page.evaluate(() => (document.documentElement.dataset.studentView = "on"));
  await expect(page.locator("#cover-replies")).toBeHidden();
  await page.keyboard.press("r");
  await expect(page.locator(".toolbar-status")).toContainText(/student view/i);
  await expect(replies(page)).toBeHidden();
});
