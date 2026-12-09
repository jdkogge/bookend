import { test, expect } from "@playwright/test";

const heading = (page) => page.getByRole("heading", { level: 1 });

test("the app opens to the schedule (the welcome box is tested in welcome.spec.js)", async ({ page }) => {
  await page.goto("/");
  await expect(heading(page)).toHaveText("Schedule");
  await expect(page.getByRole("link", { name: "Schedule" })).toHaveAttribute("aria-current", "page");
});

test("tabs are Schedule, Plans, Classes, Grades, Data; Setup is separate", async ({ page }) => {
  await page.goto("/");
  const tabs = page.getByRole("navigation", { name: "Main" }).getByRole("link");
  // Check what screen readers hear (the glyphs are hidden from them).
  await expect(tabs).toHaveCount(5);
  for (const [i, name] of ["Schedule", "Plans", "Classes", "Grades", "Data"].entries()) {
    await expect(tabs.nth(i)).toHaveAccessibleName(name);
  }
  await page.getByRole("link", { name: "Setup", exact: true }).click();
  await expect(heading(page)).toHaveText("Setup");
  // The logo and name open Setup too.
  await page.goto("/#/classes");
  await page.getByRole("link", { name: "Bookended: open Setup" }).click();
  await expect(page).toHaveURL(/#\/settings$/);
});

test("theme follows the system, then remembers the user's choice", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "dark");

  await page.keyboard.press("Shift+T"); // light/dark: a shortcut (and Setup → Appearance)
  await expect(html).toHaveAttribute("data-theme", "light");

  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "light");
});

test("? opens the shortcut cheat sheet and Esc closes it", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("?");
  const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText("This list of shortcuts");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
});

test("letter shortcuts switch pages", async ({ page }) => {
  await page.goto("/#/calendar");
  await expect(heading(page)).toHaveText("Schedule");
  await page.keyboard.press("p");
  await expect(heading(page)).toHaveText("Plans");
  await page.keyboard.press("c");
  await expect(heading(page)).toHaveText("Classes");
  await page.keyboard.press("g");
  await expect(heading(page)).toHaveText("Grades");
  await page.keyboard.press(",");
  await expect(heading(page)).toHaveText("Setup");
  await page.keyboard.press("s");
  await expect(heading(page)).toHaveText("Schedule");
});

test("Cmd/Ctrl shortcuts are left to the browser", async ({ page }) => {
  await page.goto("/#/settings");

  await expect(page.locator('[data-path="settings"]').first()).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("ControlOrMeta+c");
  await expect(heading(page)).toHaveText("Setup");
});

test("toolbar shortcuts only work on their own page", async ({ page }) => {
  await page.goto("/#/classes");

  await expect(page.locator('[data-path="classes"]').first()).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("n");
  const dialog = page.getByRole("dialog", { name: "New class" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  // On the schedule, N starts a new folder instead.
  await page.keyboard.press("s");
  await page.keyboard.press("n");
  await expect(heading(page)).toHaveText("Untitled folder");
  await expect(page.getByLabel("Title")).toBeFocused();
});

test("[ and ] hide panels, and it's remembered", async ({ page }) => {
  await page.goto("/#/calendar");
  const leftBody = page.locator("#left-panel-body");
  const rightBody = page.locator("#right-panel-body");
  await expect(leftBody).toBeVisible();
  await page.keyboard.press("[");
  await expect(leftBody).toBeHidden();
  await page.keyboard.press("]");
  await expect(rightBody).toBeHidden();
  await page.reload();
  await expect(leftBody).toBeHidden();
  await page.getByRole("button", { name: "Show left panel" }).click();
  await expect(leftBody).toBeVisible();
});

test("Esc leaves a text field so shortcuts work again", async ({ page }) => {
  await page.goto("/#/classes");

  await expect(page.locator('[data-path="classes"]').first()).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("n");
  const dialog = page.getByRole("dialog", { name: "New class" });
  await dialog.getByLabel("Name").fill("3A");
  await dialog.getByLabel("Grade level").selectOption({ label: "3rd grade" });
  await dialog.getByLabel("Name").press("Enter");
  const field = page.getByLabel(/Add students/);
  await expect(field).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(field).not.toBeFocused();
  await page.keyboard.press("s");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Schedule");
});

test("the cheat sheet groups each page's shortcuts, with nothing left over", async ({ page }) => {
  for (const [path, groups] of [
    ["calendar", ["Moving around", "Adding"]],
    ["classwork", ["Shelves and folders", "Making", "The selected item", "Timeline"]],
    ["classes", ["Students", "Classes"]],
    ["grades", ["Grading", "Moving around", "Naming pages", "Page tools", "Views and scans"]],
  ]) {
    await page.goto(`/#/${path}`);
    await expect(page.locator(`[data-path="${path}"]`).first()).toHaveAttribute("aria-current", "page");
    await page.keyboard.press("?");
    const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    const headings = sheet.locator(".shortcut-group .label");
    await expect(headings).toHaveText([...groups, "Go to", "General", "Panels"]);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
  }
});
