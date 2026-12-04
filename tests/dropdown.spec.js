import { test, expect } from "@playwright/test";

const list = (page) => page.locator(".dropdown-list");

test("dropdowns open the app's own list: click to pick, or use the keys", async ({ page }) => {
  await page.goto("/#/classes");
  await expect(page.locator('[data-path="classes"]').first()).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("n");
  const dialog = page.getByRole("dialog", { name: "New class" });
  const grade = dialog.getByLabel("Grade level");

  // Click: our list opens under the box, with the current choice checked.
  await grade.click();
  await expect(list(page)).toBeVisible();
  await expect(list(page).locator("li.is-current")).toHaveCount(1);
  await list(page).getByText("3rd grade", { exact: true }).click();
  await expect(list(page)).toHaveCount(0);
  await expect(grade).toHaveValue("3");
  await expect(dialog).toBeVisible();

  // Keys: ↓ opens, letters jump, Enter picks; Esc closes the list only.
  await grade.focus();
  await page.keyboard.press("ArrowDown");
  await expect(list(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(list(page)).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.press("k");
  await page.keyboard.press("Enter");
  await expect(grade).toHaveValue("K");

  // Clicking elsewhere closes it without changing anything.
  await grade.click();
  await dialog.getByLabel("Name").click();
  await expect(list(page)).toHaveCount(0);
  await expect(grade).toHaveValue("K");
});
