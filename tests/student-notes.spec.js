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

test("a new note saves when you click away (blank saves nothing); notes in the log can be edited", async ({ page }) => {
  await setup(page);
  const panel = page.getByRole("complementary").last();
  const notes = panel.getByRole("list", { name: "Notes" });
  // Blank: clicking away saves nothing.
  await panel.getByLabel("New note").click();
  await panel.getByLabel("About").click();
  await expect(notes).toContainText("No notes yet.");
  // Ticking Check-in keeps the note open; clicking away then saves it.
  await panel.getByLabel("New note").fill("Forgot apron");
  await panel.getByLabel("Check-in reminder").check();
  await expect(notes).toContainText("No notes yet.");
  await panel.getByLabel("About").click();
  await expect(notes).toContainText("Forgot apron");
  await expect(notes).toContainText("● check in");
  await expect(panel.getByLabel("New note")).toHaveValue("");
  // Tab away saves too.
  await panel.getByLabel("New note").fill("Helped clean up");
  await panel.getByLabel("New note").press("Tab");
  await panel.getByLabel("Note date").press("Tab");
  await panel.getByLabel("Check-in reminder").press("Tab");
  await panel.getByRole("button", { name: "Add note" }).press("Tab");
  await expect(notes.locator(".note-text")).toHaveText(["Helped clean up", "Forgot apron"]);

  // Edit a note: click it, change it, click away. One Undo step.
  await notes.getByText("Forgot apron").click();
  const edit = panel.getByLabel(/^Edit note from/);
  await expect(edit).toBeFocused();
  await edit.fill("Forgot apron again");
  await panel.getByLabel("About").click();
  await expect(notes).toContainText("Forgot apron again");
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect(notes.getByText("Forgot apron", { exact: true })).toBeVisible();
  // Esc puts it back as it was.
  await notes.getByText("Forgot apron", { exact: true }).click();
  await panel.getByLabel(/^Edit note from/).fill("Something else");
  await page.keyboard.press("Escape");
  await expect(notes).not.toContainText("Something else");
  await page.reload();
  await page.getByRole("button", { name: /^Ana/ }).click();
  await expect(notes.locator(".note-text")).toHaveCount(2);
});
