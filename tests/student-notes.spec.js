import { test, expect } from "@playwright/test";

async function setup(page) {
  await page.clock.install({ time: new Date("2026-12-03T09:00:00") });
  await page.goto("/#/classes");
  await page.evaluate(async () => {
    const c = await import("/src/data/classes.js");
    const k = await c.saveClass({ name: "3A", grade: "3" });
    await c.addStudents(k.id, ["Ana", "Ben"]);
    await c.setCurrentClassId(k.id);
  });
  await page.reload();
  await page.getByRole("button", { name: /^Ana/ }).click();
}

test("about note autosaves and stays while typing; dated notes with check-in", async ({ page }) => {
  await setup(page);
  const panel = page.getByRole("complementary").last();
  await panel.getByLabel("About").fill("Sits by the door");
  await expect(panel.getByText("Saved")).toBeVisible();
  await expect(panel.getByLabel("About")).toBeFocused();

  await panel.getByLabel("New note").fill("Upset about clay breaking");
  await panel.getByLabel("Check-in reminder").check();
  await panel.getByRole("button", { name: "Add note" }).click();
  const notes = panel.getByRole("list", { name: "Notes" });
  await expect(notes).toContainText("Upset about clay breaking");
  await expect(notes).toContainText("Dec 3");
  await expect(notes).toContainText("● check in");
  await expect(page.getByRole("button", { name: /^Ana\W*check in/ })).toBeVisible();

  await notes.getByRole("button", { name: "Done" }).click();
  await expect(notes).toContainText("✓ checked in");
  await expect(page.getByRole("button", { name: /^Ana\W*check in/ })).toHaveCount(0);

  await page.reload();
  await page.getByRole("button", { name: /^Ana/ }).click();
  await expect(panel.getByLabel("About")).toHaveValue("Sits by the door");
  await panel.getByRole("button", { name: /^Delete note/ }).click();
  await expect(notes).toContainText("No notes yet.");
});

test("Enter adds a note (Shift+Enter is a new line); notes in the log can be edited; × deletes", async ({ page }) => {
  await setup(page);
  const panel = page.getByRole("complementary").last();
  const notes = panel.getByRole("list", { name: "Notes" });
  const box = panel.getByLabel("New note");
  await expect(panel.locator(".note-hint")).toContainText("to save.");
  // Blank: Enter saves nothing; clicking away doesn't save either.
  await box.press("Enter");
  await expect(notes).toContainText("No notes yet.");
  await box.fill("Forgot apron");
  await panel.getByLabel("About").click();
  await expect(notes).toContainText("No notes yet.");
  // Shift+Enter is a new line; Enter adds it, with the check-in.
  await panel.getByLabel("Check-in reminder").check();
  await box.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("again");
  await expect(box).toHaveValue("Forgot apron\nagain");
  await page.keyboard.press("Enter");
  await expect(notes.locator(".note-text")).toHaveText(["Forgot apron\nagain"]);
  await expect(notes).toContainText("● check in");
  await expect(box).toHaveValue("");
  await expect(box).toBeFocused();
  await box.fill("Helped clean up");
  await box.press("Enter");
  await expect(notes.locator(".note-text")).toHaveText(["Helped clean up", "Forgot apron\nagain"]);

  // Edit a note: click it, change it, Enter. One Undo step.
  await notes.getByText("Helped clean up").click();
  const edit = panel.getByLabel(/^Edit note from/);
  await expect(edit).toBeFocused();
  await edit.fill("Helped clean up the wheel");
  await edit.press("Enter");
  await expect(notes).toContainText("Helped clean up the wheel");
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect(notes.getByText("Helped clean up", { exact: true })).toBeVisible();
  // Esc puts it back as it was; clicking away saves.
  await notes.getByText("Helped clean up", { exact: true }).click();
  await panel.getByLabel(/^Edit note from/).fill("Something else");
  await page.keyboard.press("Escape");
  await expect(notes).not.toContainText("Something else");
  await notes.getByText("Helped clean up", { exact: true }).click();
  await panel.getByLabel(/^Edit note from/).fill("Stayed late");
  await panel.getByLabel("About").click();
  await expect(notes).toContainText("Stayed late");

  // × shows on hover and deletes.
  const first = notes.locator(".note").first();
  await expect(first.locator(".note-delete")).toHaveCSS("opacity", "0");
  await first.hover();
  await expect(first.locator(".note-delete")).toHaveCSS("opacity", "1");
  await first.getByRole("button", { name: /^Delete note/ }).click();
  await expect(notes.locator(".note-text")).toHaveText(["Forgot apron\nagain"]);
});
