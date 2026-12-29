import { test, expect } from "@playwright/test";
import { heading, tab, openPage, waitForPage } from "./helpers.js";

test("the app opens to the calendar (the welcome box is tested in welcome.spec.js)", async ({ page }) => {
  await page.goto("/");
  await expect(heading(page)).toHaveText("Calendar");
  await expect(tab(page, "Calendar")).toHaveAttribute("aria-current", "page");
});

test("tabs are Calendar, Teach, Plans, Students, Grades, Data; Setup is separate", async ({ page }) => {
  await page.goto("/");
  const tabs = page.getByRole("navigation", { name: "Main" }).getByRole("link");
  // Check what screen readers hear (the glyphs are hidden from them).
  await expect(tabs).toHaveCount(6);
  for (const [i, name] of ["Calendar", "Teach", "Plans", "Students", "Grades", "Data"].entries()) {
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

  await page.goto("/#/settings/appearance");
  await page.locator("#look-theme").selectOption("light");
  await expect(html).toHaveAttribute("data-theme", "light");

  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "light");
});

test("? opens the shortcut cheat sheet and Esc closes it", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("?");
  const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText("This list");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
});

test("letter shortcuts switch pages: each tab's first letter", async ({ page }) => {
  await openPage(page, "calendar");
  await expect(heading(page)).toHaveText("Calendar");
  await page.keyboard.press("p");
  await expect(heading(page)).toHaveText("Plans");
  await page.keyboard.press("s");
  await expect(heading(page)).toHaveText("Students");
  await page.keyboard.press("g");
  await expect(heading(page)).toHaveText("Grades");
  await page.keyboard.press(",");
  await expect(heading(page)).toHaveText("Setup");
  await page.keyboard.press("c");
  await expect(heading(page)).toHaveText("Calendar");
});

test("Cmd/Ctrl shortcuts are left to the browser", async ({ page }) => {
  await page.goto("/#/settings");

  await expect(page.locator('[data-path="settings"]').first()).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("ControlOrMeta+c");
  await expect(heading(page)).toHaveText("Setup");
});

test("toolbar shortcuts only work on their own page", async ({ page }) => {
  await openPage(page, "classes");
  await page.keyboard.press("n");
  const dialog = page.getByRole("dialog", { name: "New class" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  // In Plans, N starts a new folder instead.
  await page.keyboard.press("p");
  await waitForPage(page, "classwork");
  await page.keyboard.press("n");
  const folder = page.getByRole("dialog", { name: "New folder" });
  await expect(folder.getByLabel("Folder name")).toBeFocused();
  // In Calendar, N goes to today ("now"); folders are made only in Plans.
  await page.keyboard.press("Escape");
  await expect(folder).toBeHidden();
  await page.keyboard.press("c");
  await waitForPage(page, "calendar");
  await expect(page.locator(".toolbar").getByRole("button", { name: /Today/ })).toContainText("N");
  await expect(page.locator(".toolbar").getByRole("button", { name: /New folder/ })).toHaveCount(0);
});

test("the arrows hide panels, and it's remembered", async ({ page }) => {
  await page.goto("/#/calendar");
  const leftBody = page.locator("#left-panel-body");
  const rightBody = page.locator("#right-panel-body");
  await expect(leftBody).toBeVisible();
  await page.getByRole("button", { name: "Hide left panel" }).click();
  await expect(leftBody).toBeHidden();
  await page.getByRole("button", { name: "Hide right panel" }).click();
  await expect(rightBody).toBeHidden();
  await page.reload();
  await expect(leftBody).toBeHidden();
  await page.getByRole("button", { name: "Show left panel" }).click();
  await expect(leftBody).toBeVisible();
});

test("[ and ] hide and show the panels, and say so where there are none", async ({ page }) => {
  await openPage(page, "calendar");
  for (const [key, side] of [["[", "left"], ["]", "right"]]) {
    const body = page.locator(`#${side}-panel-body`);
    await expect(body).toBeVisible();
    await expect(page.getByRole("button", { name: `Hide ${side} panel` })).toHaveAttribute("title", `Hide ${side} panel (${key})`);
    await page.keyboard.press(key);
    await expect(body).toBeHidden();
    await page.keyboard.press(key);
    await expect(body).toBeVisible();
  }
  await openPage(page, "settings");
  await page.keyboard.press("[");
  await expect(page.locator(".toolbar-status")).toHaveText("There’s no left panel to hide here.");
});

test("Esc leaves a text field so shortcuts work again", async ({ page }) => {
  await openPage(page, "classes");
  await page.keyboard.press("n");
  const dialog = page.getByRole("dialog", { name: "New class" });
  await dialog.getByLabel("Name").fill("3A");
  await dialog.getByLabel("Grade level").selectOption({ label: "3rd grade" });
  await dialog.getByLabel("Name").press("Enter");
  const field = page.getByLabel(/Add students/);
  await expect(field).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(field).not.toBeFocused();
  await page.keyboard.press("c");
  await expect(heading(page)).toHaveText("Calendar");
});

test("the cheat sheet groups each page's shortcuts, with nothing left over", async ({ page }) => {
  for (const [path, groups] of [
    ["calendar", ["Calendar"]],
    ["classwork", ["Folders", "Classwork", "Timeline"]],
    ["classes", ["Classes", "Students"]],
    ["teach", ["Moving around", "The script"]],
    ["data", ["Moving around", "This view", "Progress"]],
    ["grades", ["Grading", "Moving around", "Pages"]],
  ]) {
    await page.goto(`/#/${path}`);
    await expect(page.locator(`[data-path="${path}"]`).first()).toHaveAttribute("aria-current", "page");
    await page.keyboard.press("?");
    const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    const headings = sheet.locator(".shortcut-group .label");
    await expect(headings).toHaveText(groups);
    // Short lines, for a quick look.
    for (const text of await sheet.locator("dd").allTextContents()) expect(text.length, text).toBeLessThanOrEqual(40);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
  }
});
