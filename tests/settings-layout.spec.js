import { test, expect } from "@playwright/test";

// (Other tests start with every section open; these start with all closed.)
async function freshSettings(page, hash = "#/settings") {
  await page.goto("/#/settings");
  await page.evaluate(() => localStorage.removeItem("openSections"));
  await page.goto(`/${hash}`);
  await page.reload();
}

const toggle = (page, name) => page.getByRole("button", { name: new RegExp(`^${name}`) });

test("every section is one line until opened, and stays open after a reload", async ({ page }) => {
  await freshSettings(page);
  await expect(toggle(page, "Flags")).toHaveAttribute("aria-expanded", "false");
  await expect(toggle(page, "Flags")).toContainText("Your markers for student work");
  await expect(page.getByLabel("Flag 1 name")).toBeHidden();
  await toggle(page, "Flags").click();
  await expect(page.getByLabel("Flag 1 name")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Flag 1 name")).toBeVisible();
  await expect(toggle(page, "Appearance")).toHaveAttribute("aria-expanded", "false");
  // Expand all / Collapse all.
  await page.getByRole("button", { name: "Expand all" }).click();
  await expect(page.locator("#look-theme")).toBeVisible();
  await page.getByRole("button", { name: "Collapse all" }).click();
  await expect(page.locator("#look-theme")).toBeHidden();
  await expect(page.getByLabel("Flag 1 name")).toBeHidden();
});

test("a link to a section opens it", async ({ page }) => {
  await freshSettings(page, "#/settings/bell-schedule");
  await expect(toggle(page, "Bell schedule")).toHaveAttribute("aria-expanded", "true");
  await expect(toggle(page, "Bell schedule")).toBeFocused();
  await expect(toggle(page, "Sub days")).toHaveAttribute("aria-expanded", "false");
});

test("the standards list folds away on its own", async ({ page }) => {
  await freshSettings(page, "#/settings/standards");
  const section = page.getByRole("region", { name: "Standards", exact: true });
  await section.getByRole("button", { name: /Add the NCAS anchor standards/ }).click();
  const browse = section.getByRole("button", { name: "Browse standards (11)" });
  await expect(browse).toHaveAttribute("aria-expanded", "false");
  await expect(section.getByRole("list", { name: "Standards" })).toBeHidden();
  await browse.click();
  await expect(section.getByRole("list", { name: "Standards" }).locator(".std-tile")).toHaveCount(11);
});
