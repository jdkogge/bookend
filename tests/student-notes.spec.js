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
