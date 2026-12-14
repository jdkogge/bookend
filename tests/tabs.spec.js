import { test, expect } from "@playwright/test";
import { openPage, seedClass } from "./helpers.js";

const undoButton = (page) => page.getByRole("button", { name: /^Undo/ });
// Playwright treats every tab as in front, so "coming back" to one is
// played as the window getting focus.
const comeBack = (page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));

test("a save in one tab shows in the other, whose Undo starts fresh", async ({ context }) => {
  const first = await context.newPage();
  const second = await context.newPage();
  await openPage(first, "classes");
  await openPage(second, "classes");

  // Something to undo in the second tab.
  await seedClass(second, { name: "3A" });
  await expect(undoButton(second)).toBeEnabled();

  await seedClass(first, { name: "4B" });
  await expect(undoButton(second)).toBeDisabled(); // its old copies could undo the first tab's work
  await comeBack(second);
  await expect(second.getByText("4B").first()).toBeVisible();
  await expect(second.locator(".toolbar-status")).toContainText("changes from another tab");
});

test("a tab doesn't redraw while the cursor is in a box there", async ({ context }) => {
  const first = await context.newPage();
  const second = await context.newPage();
  await openPage(first, "classes");
  await openPage(second, "settings/appearance");
  const box = second.locator("main input, main textarea").first();
  await box.focus();

  await seedClass(first, { name: "4B" });
  await comeBack(second);
  await expect(box).toBeFocused();
  await expect(second.locator(".toolbar-status")).not.toContainText("another tab");
});
